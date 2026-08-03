"""
Deep Q-Network (DQN) Agent for EpiControl AI
Uses PyTorch neural network with experience replay for better epidemic policy optimization.
This replaces the Q-table with a trainable neural network.
"""

import numpy as np
import random
from collections import deque

try:
    import torch
    import torch.nn as nn
    import torch.optim as optim
    TORCH_AVAILABLE = True
except ImportError:
    TORCH_AVAILABLE = False


class DQNetwork(nn.Module):
    """Neural network for approximating Q-values."""

    def __init__(self, state_dim=5, action_dim=5, hidden_dim=128):
        super(DQNetwork, self).__init__()
        self.net = nn.Sequential(
            nn.Linear(state_dim, hidden_dim),
            nn.ReLU(),
            nn.Linear(hidden_dim, hidden_dim),
            nn.ReLU(),
            nn.Linear(hidden_dim, 64),
            nn.ReLU(),
            nn.Linear(64, action_dim)
        )

    def forward(self, x):
        return self.net(x)


class ReplayBuffer:
    """Experience replay buffer for stable training."""

    def __init__(self, capacity=5000):
        self.buffer = deque(maxlen=capacity)

    def push(self, state, action, reward, next_state, done):
        self.buffer.append((state, action, reward, next_state, done))

    def sample(self, batch_size):
        return random.sample(self.buffer, batch_size)

    def __len__(self):
        return len(self.buffer)


class DQNAgent:
    """
    Deep Q-Network Agent for epidemic policy control.

    State: [infected_ratio, child_infected, adult_infected, hospital_load, econ_cost]
    Actions: 5 discrete (no action, masks, school closure, masks+school, vaccination)
    """

    def __init__(
        self,
        state_dim=5,
        action_dim=5,
        lr=1e-3,
        gamma=0.95,
        epsilon=1.0,
        epsilon_decay=0.995,
        epsilon_min=0.05,
        batch_size=64,
        target_update_freq=10
    ):
        if not TORCH_AVAILABLE:
            raise ImportError("PyTorch is required for DQN agent. Run: pip install torch")

        self.action_dim = action_dim
        self.gamma = gamma
        self.epsilon = epsilon
        self.epsilon_decay = epsilon_decay
        self.epsilon_min = epsilon_min
        self.batch_size = batch_size
        self.target_update_freq = target_update_freq
        self.step_count = 0

        self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

        # Policy and target networks
        self.policy_net = DQNetwork(state_dim, action_dim).to(self.device)
        self.target_net = DQNetwork(state_dim, action_dim).to(self.device)
        self.target_net.load_state_dict(self.policy_net.state_dict())
        self.target_net.eval()

        self.optimizer = optim.Adam(self.policy_net.parameters(), lr=lr)
        self.replay_buffer = ReplayBuffer(capacity=5000)

        # Track Q-values for XAI
        self.last_q_values = None

    def choose_action(self, state, greedy=False):
        """Choose action using epsilon-greedy policy."""
        if not greedy and np.random.rand() < self.epsilon:
            return np.random.randint(self.action_dim)

        state_tensor = torch.FloatTensor(state).unsqueeze(0).to(self.device)
        with torch.no_grad():
            q_values = self.policy_net(state_tensor)
        self.last_q_values = q_values.cpu().numpy()[0]
        return int(q_values.argmax().item())

    def get_q_values(self, state):
        """Get Q-values for a state (used for XAI)."""
        state_tensor = torch.FloatTensor(state).unsqueeze(0).to(self.device)
        with torch.no_grad():
            q_values = self.policy_net(state_tensor)
        return q_values.cpu().numpy()[0]

    def store(self, state, action, reward, next_state, done):
        """Store transition in replay buffer."""
        self.replay_buffer.push(state, action, reward, next_state, done)

    def learn(self, state=None, action=None, reward=None, next_state=None):
        """Train on a batch from replay buffer."""
        if len(self.replay_buffer) < self.batch_size:
            return None

        batch = self.replay_buffer.sample(self.batch_size)
        states, actions, rewards, next_states, dones = zip(*batch)

        states = torch.FloatTensor(states).to(self.device)
        actions = torch.LongTensor(actions).unsqueeze(1).to(self.device)
        rewards = torch.FloatTensor(rewards).to(self.device)
        next_states = torch.FloatTensor(next_states).to(self.device)
        dones = torch.FloatTensor(dones).to(self.device)

        # Current Q-values
        current_q = self.policy_net(states).gather(1, actions).squeeze(1)

        # Target Q-values (Bellman equation)
        with torch.no_grad():
            next_q = self.target_net(next_states).max(1)[0]
            target_q = rewards + self.gamma * next_q * (1 - dones)

        loss = nn.MSELoss()(current_q, target_q)

        self.optimizer.zero_grad()
        loss.backward()
        torch.nn.utils.clip_grad_norm_(self.policy_net.parameters(), 1.0)
        self.optimizer.step()

        self.step_count += 1

        # Update target network periodically
        if self.step_count % self.target_update_freq == 0:
            self.target_net.load_state_dict(self.policy_net.state_dict())

        return loss.item()

    def decay_epsilon(self):
        """Decay exploration rate."""
        self.epsilon = max(self.epsilon * self.epsilon_decay, self.epsilon_min)

    def save(self, path="rl/dqn_model.pth"):
        """Save model weights."""
        torch.save({
            'policy_net': self.policy_net.state_dict(),
            'target_net': self.target_net.state_dict(),
            'optimizer': self.optimizer.state_dict(),
            'epsilon': self.epsilon,
        }, path)

    def load(self, path="rl/dqn_model.pth"):
        """Load model weights."""
        checkpoint = torch.load(path, map_location=self.device)
        self.policy_net.load_state_dict(checkpoint['policy_net'])
        self.target_net.load_state_dict(checkpoint['target_net'])
        self.optimizer.load_state_dict(checkpoint['optimizer'])
        self.epsilon = checkpoint.get('epsilon', self.epsilon_min)
        self.policy_net.eval()
        self.target_net.eval()


def explain_action(action, q_values, obs):
    """
    XAI: Explain why the AI chose a specific action.
    Returns human-readable reasoning and confidence score.
    """
    action_names = {
        0: "No Action",
        1: "Mask Mandate",
        2: "School Closure",
        3: "Mask + School Closure",
        4: "Vaccination Drive"
    }

    infected_ratio = obs[0] if len(obs) > 0 else 0
    hospital_load = obs[3] if len(obs) > 3 else 0

    explanations = {
        0: f"Infection rate ({infected_ratio*100:.1f}%) is manageable — no intervention needed to preserve economy.",
        1: f"Rising infection rate ({infected_ratio*100:.1f}%) — mask mandate reduces transmission by 40%.",
        2: f"Child infections spiking — school closure reduces youth contact by 70%.",
        3: f"Dual threat detected: {infected_ratio*100:.1f}% infected, hospital load {hospital_load*100:.1f}% — combined intervention maximizes control.",
        4: f"Sustained outbreak at {infected_ratio*100:.1f}% — vaccination builds lasting herd immunity.",
    }

    # Confidence: how much better is the best Q-value than average
    if q_values is not None and len(q_values) > 0:
        best_q = float(max(q_values))
        avg_q = float(np.mean(q_values))
        std_q = float(np.std(q_values)) + 1e-8
        confidence = min(100, max(0, 50 + (best_q - avg_q) / std_q * 15))
    else:
        confidence = 50.0

    return {
        'action': action,
        'action_name': action_names.get(action, "Unknown"),
        'reasoning': explanations.get(action, "AI selected optimal policy."),
        'confidence': confidence,
        'q_values': q_values.tolist() if q_values is not None else [],
        'q_value_labels': [action_names[i] for i in range(5)]
    }
