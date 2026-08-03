"""
Agent loader for EpiControl AI
Tries DQN model first, falls back to Q-table, then to a smart rule-based agent.
"""

import pickle
import os
import numpy as np
from collections import defaultdict


def load_trained_agent(action_size=5, virus_name="COVID-19"):
    """
    Load the best available trained agent.
    Priority: DQN model (.pth) > Q-table (.pkl) > Smart Rule-based fallback

    Args:
        action_size: Number of available actions
        virus_name: Name of virus model

    Returns:
        Agent object with choose_action(state) method
        str: agent type ("dqn", "qtable", or "fallback")
    """

    # 1. Try DQN model
    dqn_paths = ["rl/dqn_model.pth"]
    for path in dqn_paths:
        if os.path.exists(path):
            try:
                from rl.dqn_agent import DQNAgent
                agent = DQNAgent(state_dim=5, action_dim=action_size)
                agent.load(path)
                agent.epsilon = 0.0  # No exploration at inference
                print(f"✅ Loaded DQN model from: {path}")
                return agent, "dqn"
            except Exception as e:
                print(f"⚠️  DQN load failed ({e}), trying Q-table...")

    # 2. Try Q-table
    virus_name_clean = virus_name.lower().replace(" ", "_").replace("(", "").replace(")", "").replace("-", "")
    qtable_paths = [
        f"rl/q_table_{virus_name_clean}.pkl",
        f"rl/q_table_{virus_name.lower().replace(' ', '_').replace('-', '_')}.pkl",
        "rl/q_table_covid19.pkl",
        "rl/q_table.pkl",
    ]

    for path in qtable_paths:
        if os.path.exists(path):
            try:
                from rl.agent import QLearningAgent
                with open(path, "rb") as f:
                    loaded_q_table = pickle.load(f)

                if len(loaded_q_table) > 5:  # More than just empty states
                    agent = QLearningAgent(action_size=action_size)
                    agent.q_table = defaultdict(lambda: np.zeros(action_size))
                    for state, values in loaded_q_table.items():
                        agent.q_table[state] = np.array(values) if isinstance(values, list) else values
                    agent.epsilon = 0.0
                    print(f"✅ Loaded Q-table from: {path} ({len(loaded_q_table)} states)")
                    return agent, "qtable"
                else:
                    print(f"⚠️  Q-table at {path} is nearly empty, using fallback...")
            except Exception as e:
                print(f"⚠️  Q-table load failed ({e}), trying fallback...")

    # 3. Smart rule-based fallback agent
    print("ℹ️  Using smart rule-based agent (no trained model found).")
    return SmartRuleAgent(action_size), "fallback"


class SmartRuleAgent:
    """
    Deterministic rule-based epidemic response agent.
    Used as fallback when no trained model is available.
    Implements evidence-based intervention thresholds.
    """

    def __init__(self, action_size=5):
        self.action_size = action_size
        self.epsilon = 0.0
        self.last_q_values = None

    def choose_action(self, state):
        """
        Choose action based on epidemic state rules.
        State: [infected_ratio, child_infected, adult_infected, hospital_load, econ_cost]
        """
        if len(state) < 5:
            return 0

        infected_ratio = float(state[0])
        child_infected = float(state[1])
        hospital_load = float(state[3])

        # Simulated Q-values for XAI display
        self.last_q_values = self._simulate_q_values(state)

        # Rule-based decision tree
        if infected_ratio > 0.30 or hospital_load > 0.8:
            return 4  # Vaccination drive (severe outbreak)
        elif infected_ratio > 0.20:
            return 3  # Mask + School closure (high spread)
        elif infected_ratio > 0.10 and child_infected > 0.05:
            return 2  # School closure (children affected)
        elif infected_ratio > 0.05:
            return 1  # Mask mandate (early spread)
        else:
            return 0  # No action (controlled)

    def _simulate_q_values(self, state):
        """Generate plausible Q-values based on state for XAI display."""
        infected_ratio = float(state[0])
        base = -5.0
        q = np.array([
            base - infected_ratio * 10,         # No action
            base - infected_ratio * 8 - 0.5,    # Masks
            base - infected_ratio * 7 - 0.8,    # School closure
            base - infected_ratio * 6 - 1.2,    # Masks + School
            base - infected_ratio * 5 - 1.5,    # Vaccination
        ])
        return q

    def get_q_values(self, state):
        return self._simulate_q_values(state)

