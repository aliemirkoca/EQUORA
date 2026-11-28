r"""Faz 2A.2 — RL Dinamik İndirim Eğitim (Val Best Checkpoint), 6'lı Yarış & Stres Testi (RLPricingTrainer).

Girdi:
    - `RLPricingConfig`, `MLConfig`, 3'lü kronolojik `EpisodePool` (Train/Val/Test),
      dondurulmuş Faz 1 `EquoraHurdleModel`, optimal eşik `theta*` ve
      `CounterfactualDemandModel`.

Çıktı:
    - `models/rl_pricing_v1/best_maskable_ppo.zip` ve `maskable_ppo.zip`:
      Validation CRN üzerinde en yüksek `total_social_economic_tl` veren ağırlıklar.
    - `models/rl_pricing_v1/dqn_benchmark.zip`: Kıyaslama Double DQN ajanı.
    - `models/rl_pricing_v1/rl_metadata.json`: Eğitim meta verileri + Bileşen 3
      Smart Reorder'ın okuyacağı kategori bazlı kurtarma oranları (`category_salvage_ratios`).
    - `reports/phase2a_rl_eval/rl_evaluation_report.json` & `summary.md`:
      6 politikanın çıkar çatışmasız metrikleri, ikili eşleştirilmiş t-testleri
      (`MaskablePPO vs. NoDiscountPolicy` & `MaskablePPO vs. Phase1MLFixedDiscountPolicy`)
      ve stres testleri.

Rol:
    - Lineer LR decay (`3e-4 -> 3e-5`), ayrık actor-critic mimarisi (`pi=[128,128],
      vf=[128,128]`), her 25k adımda Validation CRN en iyi checkpoint seçimi ve
      tutarlı sosyal-ekonomik amaç fonksiyonuyla Faz 2A.2 RL ajanını eğitir.
"""

from __future__ import annotations

import json
import os
import time
from dataclasses import dataclass, replace
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable

os.environ.setdefault("TF_ENABLE_ONEDNN_OPTS", "0")
os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "3")

import numpy as np
import torch
from sb3_contrib import MaskablePPO
from sb3_contrib.common.wrappers import ActionMasker
from scipy import stats
from stable_baselines3 import DQN
from stable_baselines3.common.callbacks import BaseCallback

from src.ml_pipeline.config import MLConfig
from src.ml_pipeline.hurdle_model import EquoraHurdleModel
from src.rl_pricing.baselines import (
    BasePricingPolicy,
    MyopicExpectedValuePolicy,
    NoDiscountPolicy,
    Phase1MLFixedDiscountPolicy,
    StaticRulePolicy,
)
from src.rl_pricing.config import RLPricingConfig
from src.rl_pricing.demand_model import CounterfactualDemandModel
from src.rl_pricing.discount_env import EquoraDiscountEnv
from src.rl_pricing.episode_builder import BatchEpisode, EpisodePool


def _mask_fn(env: EquoraDiscountEnv) -> np.ndarray:
    """ActionMasker wrapper için aksiyon maskesi erişim fonksiyonu."""
    return env.action_masks()


def _linear_lr_schedule(
    initial_lr: float,
    end_fraction: float = 0.10,
) -> Callable[[float], float]:
    """SB3 için lineer öğrenme oranı düşüş fonksiyonu (progress: 1.0 -> 0.0)."""
    def _schedule(progress_remaining: float) -> float:
        return float(initial_lr * (end_fraction + (1.0 - end_fraction) * progress_remaining))
    return _schedule


class _MaskablePPOPolicyAdapter(BasePricingPolicy):
    """Eğitilmiş MaskablePPO ajanını ortak değerlendirme arayüzüne bağlar."""

    name = "MaskablePPO"

    def __init__(self, model: MaskablePPO) -> None:
        self.model = model

    def select_action(
        self,
        env: EquoraDiscountEnv,
        obs: np.ndarray,
        mask: np.ndarray,
    ) -> int:
        action, _ = self.model.predict(obs, action_masks=mask, deterministic=True)
        return int(action)


class _DQNPolicyAdapter(BasePricingPolicy):
    """Eğitilmiş DQN ajanını maskeli değerlendirme arayüzüne bağlar."""

    name = "DQN_Benchmark"

    def __init__(self, model: DQN) -> None:
        self.model = model

    def select_action(
        self,
        env: EquoraDiscountEnv,
        obs: np.ndarray,
        mask: np.ndarray,
    ) -> int:
        obs_t = torch.as_tensor(obs.reshape(1, -1), dtype=torch.float32, device=self.model.device)
        with torch.no_grad():
            q_vals = self.model.q_net(obs_t).cpu().numpy().reshape(-1)
        masked_q = np.where(mask, q_vals, -1e9)
        return int(np.argmax(masked_q))


class ValidationCRNCallback(BaseCallback):
    """Her `eval_freq` adımda Validation epizotlarında CRN değerlendirmesi yapıp en iyi modeli saklar."""

    def __init__(
        self,
        val_env: EquoraDiscountEnv,
        val_episodes: list[BatchEpisode],
        eval_freq: int,
        best_save_path: Path,
        base_seed: int,
        verbose: int = 0,
    ) -> None:
        super().__init__(verbose=verbose)
        self.val_env = val_env
        self.val_episodes = val_episodes
        self.eval_freq = max(1, int(eval_freq))
        self.best_save_path = Path(best_save_path)
        self.base_seed = int(base_seed)

        self.best_social_economic_tl: float = -float("inf")
        self.best_step: int = 0
        self.history: list[dict[str, float]] = []
        self._next_eval_step: int = self.eval_freq

    def _run_val_eval(self) -> None:
        adapter = _MaskablePPOPolicyAdapter(self.model)  # type: ignore[arg-type]
        res = RLPricingTrainer.evaluate_policy_on_episodes(
            policy=adapter,
            env=self.val_env,
            episodes=self.val_episodes,
            base_seed=self.base_seed,
        )
        score = float(res["total_social_economic_tl"])
        rec = {
            "timesteps": int(self.num_timesteps),
            "val_social_economic_tl": round(score, 2),
            "val_net_economic_tl": round(float(res["total_net_economic_tl"]), 2),
            "val_mean_reward": round(float(res["mean_episode_reward"]), 5),
            "val_avg_discount_pct": round(float(res["avg_discount_pct"]), 2),
        }
        self.history.append(rec)

        if score > self.best_social_economic_tl:
            self.best_social_economic_tl = score
            self.best_step = int(self.num_timesteps)
            self.model.save(str(self.best_save_path))

    def _on_step(self) -> bool:
        if self.num_timesteps >= self._next_eval_step:
            self._run_val_eval()
            while self._next_eval_step <= self.num_timesteps:
                self._next_eval_step += self.eval_freq
        return True

    def _on_training_end(self) -> None:
        # Son adımı da değerlendirerek hiçbir ilerlemeyi kaçırma
        if not self.history or self.history[-1]["timesteps"] < self.num_timesteps:
            self._run_val_eval()


@dataclass
class RLTrainingEvaluationOutput:
    """RLPricingTrainer tam eğitim, değerlendirme ve stres testi paketi."""

    ppo_model: MaskablePPO
    dqn_model: DQN | None
    report: dict[str, Any]
    category_salvage_ratios: dict[str, float]
    report_json_path: str
    summary_md_path: str


class RLPricingTrainer:
    """MaskablePPO (Val Best Checkpoint) + DQN eğitim, 6'lı yarış ve stres testi orkestratörü."""

    def __init__(
        self,
        rl_config: RLPricingConfig,
        ml_config: MLConfig | None = None,
    ) -> None:
        self.rl_config = rl_config
        self.ml_config = ml_config or MLConfig()
        self.rl_config.ensure_directories()

    # -------------------------------------------------------------------------
    # 1) Ortak Rastgele Sayılarla (CRN) Deterministik Değerlendirme
    # -------------------------------------------------------------------------
    @staticmethod
    def evaluate_policy_on_episodes(
        policy: BasePricingPolicy,
        env: EquoraDiscountEnv,
        episodes: list[BatchEpisode],
        base_seed: int,
    ) -> dict[str, Any]:
        """Verilen politikayı tüm epizotlarda sabit CRN tohumlarıyla değerlendirir."""
        n_eps = len(episodes)
        ep_gross_rev = np.zeros(n_eps, dtype=np.float64)
        ep_market_net_rev = np.zeros(n_eps, dtype=np.float64)
        ep_commissions = np.zeros(n_eps, dtype=np.float64)
        ep_sold_units = np.zeros(n_eps, dtype=np.float64)
        ep_waste_units = np.zeros(n_eps, dtype=np.float64)
        ep_waste_tl = np.zeros(n_eps, dtype=np.float64)
        ep_co2_kg = np.zeros(n_eps, dtype=np.float64)
        ep_rewards = np.zeros(n_eps, dtype=np.float64)
        ep_avg_discounts = np.zeros(n_eps, dtype=np.float64)
        ep_changes = np.zeros(n_eps, dtype=np.float64)
        ep_categories: list[str] = []
        total_steps = 0
        total_violations = 0
        discounted_episodes = 0

        for idx in range(n_eps):
            obs, info = env.reset(
                seed=base_seed + idx,
                options={"episode_idx": idx},
            )
            done = False
            ep_rew = 0.0
            while not done:
                mask = env.action_masks()
                action = policy.select_action(env, obs, mask)
                obs, reward, terminated, truncated, info = env.step(action)
                ep_rew += float(reward)
                done = terminated or truncated

            ep_gross_rev[idx] = float(info["gross_revenue_tl"])
            ep_market_net_rev[idx] = float(info["market_net_revenue_tl"])
            ep_commissions[idx] = float(info["equora_commission_tl"])
            ep_sold_units[idx] = float(info["sold_units"])
            ep_waste_units[idx] = float(info["residual_waste_units"])
            ep_waste_tl[idx] = float(info["residual_waste_tl"])
            ep_co2_kg[idx] = float(info["residual_co2_kg"])
            ep_rewards[idx] = ep_rew
            ep_avg_discounts[idx] = float(info["avg_discount_applied"])
            ep_changes[idx] = float(info["discount_changes"])
            ep_categories.append(str(info["category"]))
            total_steps += int(info["discount_steps"])
            total_violations += int(info["monotonic_violations"])
            if float(info["avg_discount_applied"]) > 1e-6:
                discounted_episodes += 1

        # Çıkar Çatışmasız Tutarlı İş ve Sosyal-Ekonomik Amaç Metrikleri:
        #   net_economic_tl    = gross_revenue_tl - waste_tl * RESIDUAL_WASTE_PENALTY_MULT
        #   social_economic_tl = net_economic_tl - residual_co2_kg * CO2_SHADOW_PRICE_TL_PER_KG
        ep_net_econ = ep_gross_rev - ep_waste_tl * env.config.RESIDUAL_WASTE_PENALTY_MULT
        ep_social_econ = ep_net_econ - ep_co2_kg * env.config.CO2_SHADOW_PRICE_TL_PER_KG

        return {
            "policy_name": policy.name,
            "episodes": n_eps,
            "total_gross_revenue_tl": round(float(np.sum(ep_gross_rev)), 2),
            "total_revenue_tl": round(float(np.sum(ep_gross_rev)), 2),
            "total_market_net_revenue_tl": round(float(np.sum(ep_market_net_rev)), 2),
            "total_commission_tl": round(float(np.sum(ep_commissions)), 2),
            "total_net_economic_tl": round(float(np.sum(ep_net_econ)), 2),
            "total_social_economic_tl": round(float(np.sum(ep_social_econ)), 2),
            "total_sold_units": int(round(float(np.sum(ep_sold_units)))),
            "total_residual_waste_units": int(round(float(np.sum(ep_waste_units)))),
            "total_residual_waste_tl": round(float(np.sum(ep_waste_tl)), 2),
            "total_residual_co2_kg": round(float(np.sum(ep_co2_kg)), 2),
            "mean_episode_reward": round(float(np.mean(ep_rewards)), 5),
            "avg_discount_pct": round(float(np.mean(ep_avg_discounts)) * 100.0, 2),
            "discounted_episode_pct": round(100.0 * discounted_episodes / max(n_eps, 1), 2),
            "price_change_rate_per_episode": round(float(np.mean(ep_changes)), 3),
            "total_steps": int(total_steps),
            "monotonic_violations": int(total_violations),
            # Ham vektörler (istatistiksel test & salvage hesabı için; JSON'a yazılmaz)
            "_ep_gross_rev": ep_gross_rev,
            "_ep_net_econ": ep_net_econ,
            "_ep_social_econ": ep_social_econ,
            "_ep_waste_units": ep_waste_units,
            "_ep_waste_tl": ep_waste_tl,
            "_ep_co2_kg": ep_co2_kg,
            "_ep_categories": ep_categories,
        }

    @staticmethod
    def _paired_ttest_block(
        target_raw: dict[str, Any],
        ref_raw: dict[str, Any],
    ) -> dict[str, Any]:
        """İki politika arasında CRN eşleştirilmiş t-test ve %95 güven aralığı üretir."""
        out: dict[str, Any] = {}
        for metric_key, label, sign in (
            ("_ep_social_econ", "social_economic_tl", 1.0),
            ("_ep_net_econ", "net_economic_tl", 1.0),
            ("_ep_gross_rev", "gross_revenue_tl", 1.0),
            ("_ep_waste_units", "waste_units_reduced", -1.0),
            ("_ep_co2_kg", "co2_kg_prevented", -1.0),
        ):
            diff = sign * (target_raw[metric_key] - ref_raw[metric_key])
            mean_d = float(np.mean(diff))
            std_d = float(np.std(diff, ddof=1)) if len(diff) > 1 else 0.0
            se_d = std_d / np.sqrt(max(len(diff), 1))
            if std_d <= 1e-12:
                t_stat, p_val = 0.0, 1.0
            else:
                t_stat, p_val = stats.ttest_1samp(diff, popmean=0.0)
            out[label] = {
                "mean_diff_per_episode": round(mean_d, 4),
                "ci95_low": round(mean_d - 1.96 * se_d, 4),
                "ci95_high": round(mean_d + 1.96 * se_d, 4),
                "t_statistic": round(float(t_stat), 4),
                "p_value": float(f"{float(p_val):.3e}"),
                "significant_at_005": bool(p_val < 0.05),
                "significant_at_001": bool(p_val < 0.01),
            }
        return out

    @staticmethod
    def _attach_relative_gains(
        policy_results: list[dict[str, Any]],
    ) -> tuple[list[dict[str, Any]], dict[str, Any], dict[str, Any]]:
        """NoDiscountPolicy'ye göre göreli artışlar + PPO vs NoDiscount ve PPO vs Phase1ML t-testleri."""
        base = next(r for r in policy_results if r["policy_name"] == "NoDiscountPolicy")
        base_rev = base["total_gross_revenue_tl"]
        base_net = base["total_net_economic_tl"]
        base_soc = base["total_social_economic_tl"]
        base_waste = base["total_residual_waste_units"]
        base_co2 = base["total_residual_co2_kg"]

        cleaned: list[dict[str, Any]] = []
        ppo_raw: dict[str, Any] | None = None
        ml_fixed_raw: dict[str, Any] | None = None

        for r in policy_results:
            if r["policy_name"] == "MaskablePPO":
                ppo_raw = r
            elif r["policy_name"] == "Phase1MLFixedDiscountPolicy":
                ml_fixed_raw = r

            row = {k: v for k, v in r.items() if not k.startswith("_")}
            row["revenue_lift_vs_nodisc_pct"] = round(
                100.0 * (r["total_gross_revenue_tl"] - base_rev) / max(abs(base_rev), 1e-6), 2
            )
            row["net_economic_lift_vs_nodisc_pct"] = round(
                100.0 * (r["total_net_economic_tl"] - base_net) / max(abs(base_net), 1e-6), 2
            )
            row["social_economic_lift_vs_nodisc_pct"] = round(
                100.0 * (r["total_social_economic_tl"] - base_soc) / max(abs(base_soc), 1e-6), 2
            )
            row["waste_reduction_vs_nodisc_pct"] = round(
                100.0 * (base_waste - r["total_residual_waste_units"]) / max(base_waste, 1),
                2,
            )
            prevented_co2 = base_co2 - r["total_residual_co2_kg"]
            row["prevented_co2_vs_nodisc_kg"] = round(prevented_co2, 2)
            row["prevented_co2_vs_nodisc_tons"] = round(prevented_co2 / 1000.0, 3)
            row["co2_reduction_vs_nodisc_pct"] = round(
                100.0 * prevented_co2 / max(base_co2, 1e-6), 2
            )
            cleaned.append(row)

        sig_vs_nodisc = (
            RLPricingTrainer._paired_ttest_block(ppo_raw, base)
            if ppo_raw is not None
            else {}
        )
        sig_vs_mlfixed = (
            RLPricingTrainer._paired_ttest_block(ppo_raw, ml_fixed_raw)
            if (ppo_raw is not None and ml_fixed_raw is not None)
            else {}
        )
        return cleaned, sig_vs_nodisc, sig_vs_mlfixed

    @staticmethod
    def _compute_category_salvage_ratios(
        ppo_raw: dict[str, Any],
        base_raw: dict[str, Any],
    ) -> dict[str, float]:
        """Kategori bazlı RL kurtarma oranını (`salvage_ratio`) hesaplar (Bileşen 3 Smart Reorder için).

        Tanım:
            Bir kategoride müdahalesiz fire değerinin (`base_waste_tl`) RL dinamik indirimle
            ne kadarının net olarak geri kazanıldığı (kurtarılan fire TL × ortalama satış değeri):
            `salvage_c = clip( (base_waste_tl - ppo_waste_tl) / base_waste_tl * (1 - avg_disc), 0.10, 0.55 )`
        """
        cats = base_raw["_ep_categories"]
        base_w = base_raw["_ep_waste_tl"]
        ppo_w = ppo_raw["_ep_waste_tl"]
        avg_d_factor = max(0.50, 1.0 - float(ppo_raw["avg_discount_pct"]) / 100.0)

        by_cat: dict[str, list[float]] = {}
        for c, bw, pw in zip(cats, base_w, ppo_w):
            if c not in by_cat:
                by_cat[c] = [0.0, 0.0]
            by_cat[c][0] += float(bw)
            by_cat[c][1] += float(pw)

        salvage_map: dict[str, float] = {}
        for c, (tot_b, tot_p) in sorted(by_cat.items()):
            if tot_b > 1e-6:
                rescued_frac = max(0.0, (tot_b - tot_p) / tot_b) * avg_d_factor
                salvage_map[c] = round(float(np.clip(rescued_frac, 0.10, 0.55)), 4)
            else:
                salvage_map[c] = 0.25
        return salvage_map

    # -------------------------------------------------------------------------
    # 2) Ana Eğitim (Val Best Checkpoint) + 6'lı Yarış + Stres Testi Akışı
    # -------------------------------------------------------------------------
    def train_and_evaluate(
        self,
        pool: EpisodePool,
        hurdle_model: EquoraHurdleModel,
        phase1_threshold: float,
        demand_model: CounterfactualDemandModel,
        train_dqn: bool = True,
    ) -> RLTrainingEvaluationOutput:
        """MaskablePPO (Val Best Checkpoint) ve DQN eğitir, test yarışı ve stres testlerini üretir."""
        device = "cuda" if torch.cuda.is_available() else "cpu"
        if device == "cpu":
            # Küçük [128, 128] MLP rollout'larında OpenMP çekirdek senkronizasyon yükünü azalt
            torch.set_num_threads(1)
        print(
            f"  [BİLGİ] RL Eğitim Cihazı: {device.upper()} | Timesteps: {self.rl_config.TOTAL_TIMESTEPS:,} | "
            f"Val Eval Sıklığı: her {self.rl_config.VAL_EVAL_FREQ_STEPS:,} adım"
        )

        # 1) Train ve Validation ortamları
        raw_train_env = EquoraDiscountEnv(
            episodes=pool.train_episodes,
            config=self.rl_config,
            demand_model=demand_model,
            hurdle_model=hurdle_model,
            phase1_threshold=phase1_threshold,
            seed=self.rl_config.SEED,
        )
        masked_train_env = ActionMasker(raw_train_env, _mask_fn)

        val_env = EquoraDiscountEnv(
            episodes=pool.val_episodes,
            config=self.rl_config,
            demand_model=demand_model,
            hurdle_model=hurdle_model,
            phase1_threshold=phase1_threshold,
            seed=self.rl_config.SEED + 5_000,
        )
        val_cb = ValidationCRNCallback(
            val_env=val_env,
            val_episodes=pool.val_episodes,
            eval_freq=self.rl_config.VAL_EVAL_FREQ_STEPS,
            best_save_path=self.rl_config.best_ppo_model_path,
            base_seed=self.rl_config.SEED + 5_000,
        )

        # 2) Birincil Ajan: MaskablePPO (Lineer LR Decay + Ayrık pi/vf [128, 128])
        t_ppo = time.perf_counter()
        ppo_model = MaskablePPO(
            policy="MlpPolicy",
            env=masked_train_env,
            learning_rate=_linear_lr_schedule(
                self.rl_config.PPO_LEARNING_RATE,
                self.rl_config.PPO_LR_END_FRACTION,
            ),
            n_steps=self.rl_config.PPO_N_STEPS,
            batch_size=self.rl_config.PPO_BATCH_SIZE,
            gamma=self.rl_config.PPO_GAMMA,
            ent_coef=self.rl_config.PPO_ENT_COEF,
            policy_kwargs={
                "net_arch": {
                    "pi": list(self.rl_config.PPO_NET_ARCH),
                    "vf": list(self.rl_config.PPO_NET_ARCH),
                }
            },
            seed=self.rl_config.SEED,
            device=device,
            verbose=0,
        )
        ppo_model.learn(
            total_timesteps=self.rl_config.TOTAL_TIMESTEPS,
            callback=val_cb,
        )
        ppo_train_sec = time.perf_counter() - t_ppo

        # Validation'da en iyi sosyal-ekonomik skoru veren checkpoint'i aktif model yap
        if self.rl_config.best_ppo_model_path.exists():
            ppo_model = MaskablePPO.load(
                str(self.rl_config.best_ppo_model_path),
                device=device,
            )
        ppo_model.save(str(self.rl_config.ppo_model_path))
        print(
            f"  [OK] MaskablePPO eğitimi tamamlandı ({ppo_train_sec:.1f}s) | "
            f"En iyi Val Checkpoint: adım={val_cb.best_step:,} "
            f"(Val Sosyal-Eko: {val_cb.best_social_economic_tl:,.2f} TL) -> {self.rl_config.ppo_model_path.name}"
        )

        # 3) Kıyaslama Ajanı (Ablation): Double DQN
        dqn_model: DQN | None = None
        dqn_train_sec = 0.0
        if train_dqn:
            t_dqn = time.perf_counter()
            dqn_train_env = EquoraDiscountEnv(
                episodes=pool.train_episodes,
                config=self.rl_config,
                demand_model=demand_model,
                hurdle_model=hurdle_model,
                phase1_threshold=phase1_threshold,
                seed=self.rl_config.SEED + 101,
            )
            dqn_model = DQN(
                policy="MlpPolicy",
                env=dqn_train_env,
                learning_rate=self.rl_config.DQN_LEARNING_RATE,
                buffer_size=self.rl_config.DQN_BUFFER_SIZE,
                batch_size=self.rl_config.DQN_BATCH_SIZE,
                exploration_fraction=self.rl_config.DQN_EXPLORATION_FRACTION,
                gamma=self.rl_config.PPO_GAMMA,
                policy_kwargs={"net_arch": list(self.rl_config.DQN_NET_ARCH)},
                seed=self.rl_config.SEED,
                device=device,
                verbose=0,
            )
            dqn_model.learn(total_timesteps=self.rl_config.DQN_TIMESTEPS)
            dqn_train_sec = time.perf_counter() - t_dqn
            dqn_model.save(str(self.rl_config.dqn_model_path))
            print(
                f"  [OK] DQN Benchmark eğitimi tamamlandı ({dqn_train_sec:.1f}s) -> "
                f"{self.rl_config.dqn_model_path.name}"
            )

        # 4) Out-of-Time Test Yarışı (Ana Senaryo)
        policies: list[BasePricingPolicy] = [
            NoDiscountPolicy(),
            StaticRulePolicy(),
            Phase1MLFixedDiscountPolicy(),
            MyopicExpectedValuePolicy(),
            _MaskablePPOPolicyAdapter(ppo_model),
        ]
        if dqn_model is not None:
            policies.append(_DQNPolicyAdapter(dqn_model))

        test_env = EquoraDiscountEnv(
            episodes=pool.test_episodes,
            config=self.rl_config,
            demand_model=demand_model,
            hurdle_model=hurdle_model,
            phase1_threshold=phase1_threshold,
            seed=self.rl_config.SEED + 10_000,
        )

        raw_results = [
            self.evaluate_policy_on_episodes(
                policy=pol,
                env=test_env,
                episodes=pool.test_episodes,
                base_seed=self.rl_config.SEED + 10_000,
            )
            for pol in policies
        ]
        main_table, sig_vs_nodisc, sig_vs_mlfixed = self._attach_relative_gains(raw_results)

        total_mono_violations = sum(r["monotonic_violations"] for r in main_table)
        assert total_mono_violations == 0, (
            f"Monoton indirim kısıtı ihlali tespit edildi: {total_mono_violations}"
        )

        # Kategori bazlı RL kurtarma oranlarını hesapla (Bileşen 3 Smart Reorder girdisi)
        base_raw = next(r for r in raw_results if r["policy_name"] == "NoDiscountPolicy")
        ppo_raw = next(r for r in raw_results if r["policy_name"] == "MaskablePPO")
        category_salvage_ratios = self._compute_category_salvage_ratios(ppo_raw, base_raw)

        # 5) Hassasiyet / Stres Testleri
        stress_scenarios: list[dict[str, Any]] = []
        stress_specs = [
            (
                "stop_dte_0_full_window",
                "SKT Gün Sonuna Kadar İndirim (DISCOUNT_STOP_DTE=0)",
                replace(self.rl_config, DISCOUNT_STOP_DTE=0),
            ),
            (
                "cannibalization_015",
                "Stratejik Tüketici Yamyamlaşma Stresi (CANNIBALIZATION=0.15)",
                replace(self.rl_config, CANNIBALIZATION_RATE=0.15),
            ),
        ]

        eval_subset_policies: list[BasePricingPolicy] = [
            NoDiscountPolicy(),
            StaticRulePolicy(),
            Phase1MLFixedDiscountPolicy(),
            MyopicExpectedValuePolicy(),
            _MaskablePPOPolicyAdapter(ppo_model),
        ]
        for key, title, st_cfg in stress_specs:
            st_dm = CounterfactualDemandModel(st_cfg, profile=demand_model.profile)
            st_env = EquoraDiscountEnv(
                episodes=pool.test_episodes,
                config=st_cfg,
                demand_model=st_dm,
                hurdle_model=hurdle_model,
                phase1_threshold=phase1_threshold,
                seed=self.rl_config.SEED + 20_000,
            )
            st_raw = [
                self.evaluate_policy_on_episodes(
                    policy=pol,
                    env=st_env,
                    episodes=pool.test_episodes,
                    base_seed=self.rl_config.SEED + 20_000,
                )
                for pol in eval_subset_policies
            ]
            st_table, st_sig_nodisc, st_sig_ml = self._attach_relative_gains(st_raw)
            stress_scenarios.append(
                {
                    "scenario_key": key,
                    "title": title,
                    "discount_stop_dte": st_cfg.DISCOUNT_STOP_DTE,
                    "cannibalization_rate": st_cfg.CANNIBALIZATION_RATE,
                    "results": st_table,
                    "ppo_vs_nodiscount_ttest": st_sig_nodisc,
                    "ppo_vs_phase1ml_ttest": st_sig_ml,
                }
            )

        # 6) Metadata (category_salvage_ratios dahil) ve Raporları Kaydet
        metadata: dict[str, Any] = {
            "policy_version": self.rl_config.POLICY_VERSION,
            "observation_dim": 21,
            "trained_at_utc": datetime.now(timezone.utc).isoformat(),
            "device": device,
            "seed": self.rl_config.SEED,
            "phase1_threshold_used": phase1_threshold,
            "discount_grid": list(self.rl_config.DISCOUNT_GRID),
            "discount_start_max_dte": self.rl_config.DISCOUNT_START_MAX_DTE,
            "discount_stop_dte": self.rl_config.DISCOUNT_STOP_DTE,
            "enforce_monotonic_discount": self.rl_config.ENFORCE_MONOTONIC_DISCOUNT,
            "gate_with_phase1_threshold": self.rl_config.GATE_WITH_PHASE1_THRESHOLD,
            "price_churn_penalty": self.rl_config.PRICE_CHURN_PENALTY,
            "equora_commission_rate": self.rl_config.EQUORA_COMMISSION_RATE,
            "residual_waste_penalty_mult": self.rl_config.RESIDUAL_WASTE_PENALTY_MULT,
            "co2_shadow_price_tl_per_kg": self.rl_config.CO2_SHADOW_PRICE_TL_PER_KG,
            "ppo_timesteps": self.rl_config.TOTAL_TIMESTEPS,
            "ppo_best_val_step": val_cb.best_step,
            "ppo_best_val_social_economic_tl": round(val_cb.best_social_economic_tl, 2),
            "ppo_train_sec": round(ppo_train_sec, 2),
            "dqn_trained": train_dqn,
            "dqn_timesteps": self.rl_config.DQN_TIMESTEPS if train_dqn else 0,
            "dqn_train_sec": round(dqn_train_sec, 2),
            "train_episodes": len(pool.train_episodes),
            "val_episodes": len(pool.val_episodes),
            "test_episodes": len(pool.test_episodes),
            "train_date_range": [str(pool.train_date_range[0]), str(pool.train_date_range[1])],
            "val_date_range": [str(pool.val_date_range[0]), str(pool.val_date_range[1])],
            "test_date_range": [str(pool.test_date_range[0]), str(pool.test_date_range[1])],
            "batch_overlap": pool.batch_overlap,
            "category_salvage_ratios": category_salvage_ratios,
        }
        self.rl_config.metadata_path.write_text(
            json.dumps(metadata, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )

        report: dict[str, Any] = {
            "metadata": metadata,
            "val_checkpoint_history": val_cb.history,
            "main_benchmark_test": main_table,
            "ppo_vs_nodiscount_significance": sig_vs_nodisc,
            "ppo_vs_phase1ml_significance": sig_vs_mlfixed,
            "total_monotonic_violations": total_mono_violations,
            "category_salvage_ratios": category_salvage_ratios,
            "stress_tests": stress_scenarios,
        }
        self.rl_config.eval_report_path.write_text(
            json.dumps(report, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        summary_md = self._render_markdown_summary(report)
        self.rl_config.eval_summary_path.write_text(summary_md, encoding="utf-8")

        return RLTrainingEvaluationOutput(
            ppo_model=ppo_model,
            dqn_model=dqn_model,
            report=report,
            category_salvage_ratios=category_salvage_ratios,
            report_json_path=str(self.rl_config.eval_report_path),
            summary_md_path=str(self.rl_config.eval_summary_path),
        )

    @staticmethod
    def _render_markdown_summary(report: dict[str, Any]) -> str:
        """Jüri ve mühendislik sunumu için Faz 2A.2 RL Markdown değerlendirme raporu."""
        meta = report["metadata"]
        main = report["main_benchmark_test"]
        sig_nd = report["ppo_vs_nodiscount_significance"]
        sig_ml = report["ppo_vs_phase1ml_significance"]

        lines: list[str] = [
            "# EQUORA Faz 2A.2 — RL Dinamik İndirim Motoru Değerlendirme Raporu",
            "",
            "## 1. Eğitim, Gözlem Uzayı ve Çıkar Çatışmasız Amaç Özeti",
            f"- **Politika Versiyonu:** `{meta['policy_version']}` (`21` boyutlu durum uzayı, ayrık `pi=[128,128]` / `vf=[128,128]`)",
            f"- **Birincil Ajan:** `MaskablePPO` (`{meta['ppo_timesteps']:,}` adım, `{meta['ppo_train_sec']:.1f} sn`, en iyi Val Checkpoint: adım `{meta['ppo_best_val_step']:,}` -> `{meta['ppo_best_val_social_economic_tl']:,.2f} TL`)",
            f"- **Kıyaslama Ajanı:** `DQN` (`{meta['dqn_timesteps']:,}` adım, `{meta['dqn_train_sec']:.1f} sn`)" if meta["dqn_trained"] else "- **Kıyaslama Ajanı:** Atlandı",
            f"- **3'lü Kronolojik Bölme:** Train `{meta['train_episodes']:,}` (`{meta['train_date_range'][0]}..{meta['train_date_range'][1]}`) | Val `{meta['val_episodes']:,}` (`{meta['val_date_range'][0]}..{meta['val_date_range'][1]}`) | Test `{meta['test_episodes']:,}` (`{meta['test_date_range'][0]}..{meta['test_date_range'][1]}`) | Kesişim: **`{meta['batch_overlap']}`**",
            f"- **Kısıtlar:** `DTE {meta['discount_start_max_dte']} -> {meta['discount_stop_dte']}` | Monotonluk: `{meta['enforce_monotonic_discount']}` (İhlal: **`{report['total_monotonic_violations']}`**) | Churn Cezası: `{meta['price_churn_penalty']}` | Faz 1 Kapısı: `theta* = {meta['phase1_threshold_used']:.2f}`",
            f"- **Çıkar Çatışmasız Komisyon Modeli:** Müşteri ödemesi (`gross_revenue_tl`) içinden `%{meta['equora_commission_rate'] * 100:.0f}` EQUORA komisyonu ayrılır; birincil amaç fonksiyonu: `Sosyal-Ekonomik Değer = Gross Gelir - Artık Fire * 0.35 - Artık CO2 * 2.50 TL/kg`.",
            "",
            "## 2. Out-of-Time Test Politika Yarışı (Ortak Rastgele Sayılar — CRN)",
            "| Politika | Brüt Gelir (TL) | Market Net (TL) | Komisyon (TL) | Net Eko. (TL) | **Sosyal-Eko. (TL)** | Artık Fire | Fire Azalışı | Önlenen CO2 (kg) | Ort. İnd. |",
            "| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |",
        ]
        for r in main:
            b = "**" if r["policy_name"] == "MaskablePPO" else ""
            lines.append(
                f"| {b}{r['policy_name']}{b} "
                f"| {r['total_gross_revenue_tl']:,.2f} "
                f"| {r['total_market_net_revenue_tl']:,.2f} "
                f"| {r['total_commission_tl']:,.2f} "
                f"| {r['total_net_economic_tl']:,.2f} "
                f"| {b}{r['total_social_economic_tl']:,.2f}{b} "
                f"| {r['total_residual_waste_units']:,} "
                f"| {r['waste_reduction_vs_nodisc_pct']:+.2f}% "
                f"| {r['prevented_co2_vs_nodisc_kg']:,.1f} "
                f"| %{r['avg_discount_pct']:.1f} |"
            )

        for title, sig in (
            ("3A. İstatistiksel Anlamlılık: MaskablePPO vs. NoDiscountPolicy (Eşleştirilmiş t-Test)", sig_nd),
            ("3B. İstatistiksel Anlamlılık: MaskablePPO vs. Phase1MLFixedDiscountPolicy (Eşleştirilmiş t-Test)", sig_ml),
        ):
            if sig:
                lines.extend(
                    [
                        "",
                        f"## {title}",
                        "| Metrik (Epizot Başına Fark) | Ortalama Fark | %95 Güven Aralığı | t-İstatistiği | p-Değeri | Anlamlı (p<0.05) |",
                        "| :--- | :---: | :---: | :---: | :---: | :---: |",
                    ]
                )
                for label, s in sig.items():
                    lines.append(
                        f"| `{label}` | {s['mean_diff_per_episode']:+.4f} "
                        f"| [{s['ci95_low']:+.4f}, {s['ci95_high']:+.4f}] "
                        f"| {s['t_statistic']:.2f} | `{s['p_value']:.3e}` "
                        f"| {'EVET' if s['significant_at_005'] else 'HAYIR'} |"
                    )

        lines.extend(["", "## 4. Kategori Bazlı RL Kurtarma Oranları (Smart Reorder Girdisi)"])
        lines.append("| Kategori | RL Salvage Ratio |")
        lines.append("| :--- | :---: |")
        for cat, ratio in report["category_salvage_ratios"].items():
            lines.append(f"| {cat} | `%{ratio * 100:.2f}` |")

        lines.extend(["", "## 5. Hassasiyet ve Stres Testleri (Out-of-Time Test)"])
        for sc in report["stress_tests"]:
            lines.extend(
                [
                    "",
                    f"### {sc['title']}",
                    "| Politika | Brüt Gelir (TL) | Komisyon (TL) | Net Eko. (TL) | **Sosyal-Eko. (TL)** | Artık Fire | Fire Azalışı | Önlenen CO2 (kg) | Ort. İnd. |",
                    "| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |",
                ]
            )
            for r in sc["results"]:
                b = "**" if r["policy_name"] == "MaskablePPO" else ""
                lines.append(
                    f"| {b}{r['policy_name']}{b} "
                    f"| {r['total_gross_revenue_tl']:,.2f} "
                    f"| {r['total_commission_tl']:,.2f} "
                    f"| {r['total_net_economic_tl']:,.2f} "
                    f"| {b}{r['total_social_economic_tl']:,.2f}{b} "
                    f"| {r['total_residual_waste_units']:,} "
                    f"| {r['waste_reduction_vs_nodisc_pct']:+.2f}% "
                    f"| {r['prevented_co2_vs_nodisc_kg']:,.1f} "
                    f"| %{r['avg_discount_pct']:.1f} |"
                )

        lines.append("")
        return "\n".join(lines)
