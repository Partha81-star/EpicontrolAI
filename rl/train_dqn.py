"""
DQN Training Script for EpiControl AI
Trains the Deep Q-Network agent and saves model weights.
Run: python rl/train_dqn.py
"""

import sys
import os
from pathlib import Path

# Ensure project root is on path
project_root = Path(__file__).resolve().parent.parent
if str(project_root) not in sys.path:
    sys.path.insert(0, str(project_root))

import numpy as np
import pickle
import time

from rl.env import EpiControlEnv
from rl.dqn_agent import DQNAgent
from env.seir import set_virus_params
from data.virus_configs import VIRUS_CONFIGS

# =====================
# CONFIG
# =====================
EPISODES = 300
POP_SIZE = 1000
DAYS = 60
VIRUS_NAME = "COVID-19"

virus_config = VIRUS_CONFIGS.get(VIRUS_NAME, VIRUS_CONFIGS["COVID-19"]).copy()
set_virus_params(virus_config)

print("=" * 60)
print(f"  DQN TRAINING: {VIRUS_NAME}")
print("=" * 60)
print(f"Episodes: {EPISODES}  |  Pop: {POP_SIZE}  |  Days: {DAYS}")
print(f"R0: {virus_config['R0']}  |  Beta: {virus_config['base_beta']}")
print("=" * 60)

# =====================
# ENVIRONMENT + AGENT
# =====================
env = EpiControlEnv(population_size=POP_SIZE, days=DAYS, virus_config=virus_config)
agent = DQNAgent(
    state_dim=5,
    action_dim=env.action_space.n,
    lr=1e-3,
    gamma=0.95,
    epsilon=1.0,
    epsilon_decay=0.993,
    epsilon_min=0.05,
    batch_size=64,
    target_update_freq=10
)

print(f"Device: {agent.device}")
print(f"Action Space: {env.action_space.n}  |  State Dim: 5")
print("\nStarting DQN training...")

# =====================
# TRAINING LOOP
# =====================
reward_history = []
loss_history = []
start_time = time.time()

for episode in range(EPISODES):
    set_virus_params(virus_config)
    obs = env.reset()
    state = np.array(obs, dtype=np.float32)
    done = False
    total_reward = 0
    steps = 0

    while not done:
        action = agent.choose_action(state)
        next_obs, reward, done, _ = env.step(action)
        next_state = np.array(next_obs, dtype=np.float32)

        agent.store(state, action, reward, next_state, float(done))
        loss = agent.learn()

        if loss is not None:
            loss_history.append(loss)

        state = next_state
        total_reward += reward
        steps += 1

    agent.decay_epsilon()
    reward_history.append(total_reward)

    if episode % 30 == 0 or episode == EPISODES - 1:
        avg_r = np.mean(reward_history[-30:]) if len(reward_history) >= 30 else np.mean(reward_history)
        avg_loss = np.mean(loss_history[-100:]) if loss_history else 0
        print(f"Ep {episode:3d}/{EPISODES} | Reward: {total_reward:7.2f} | Avg: {avg_r:7.2f} | "
              f"Loss: {avg_loss:.4f} | Eps: {agent.epsilon:.3f}")

training_time = time.time() - start_time

print(f"\n✅ DQN Training complete in {training_time:.1f}s ({training_time/60:.1f} min)")
print(f"   Best reward: {max(reward_history):.2f}")
print(f"   Avg reward (last 30): {np.mean(reward_history[-30:]):.2f}")

# =====================
# SAVE MODEL
# =====================
os.makedirs("rl", exist_ok=True)
model_path = "rl/dqn_model.pth"
agent.save(model_path)
print(f"✅ DQN model saved: {model_path}")

# Save training metadata
metadata = {
    "virus_name": VIRUS_NAME,
    "episodes": EPISODES,
    "final_epsilon": agent.epsilon,
    "avg_reward_last_30": float(np.mean(reward_history[-30:])),
    "best_reward": float(max(reward_history)),
    "training_time": training_time,
    "reward_history": [float(r) for r in reward_history],
    "loss_history": [float(l) for l in loss_history[-500:]],
}

with open("rl/dqn_metadata.pkl", "wb") as f:
    pickle.dump(metadata, f)

print(f"✅ Metadata saved: rl/dqn_metadata.pkl")
print("=" * 60)
print("   Run 'streamlit run app.py' to test the DQN agent!")
print("=" * 60)
