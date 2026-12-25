"""
EpiControl AI — Vercel Serverless Simulation API
Self-contained SEIR epidemic simulation engine.
No torch/streamlit required — runs in Vercel Python 3.9 environment.
"""
from http.server import BaseHTTPRequestHandler
import json
import math
import os


# ==================== VIRUS DATABASE ====================
VIRUS_CONFIGS = {
    "COVID-19":           {"R0": 2.5,  "incubation": 5,  "infectious": 7,  "mortality": 0.023, "emoji": "🦠"},
    "Influenza (H1N1)":   {"R0": 1.5,  "incubation": 2,  "infectious": 5,  "mortality": 0.0002,"emoji": "🤧"},
    "SARS-like":          {"R0": 3.5,  "incubation": 6,  "infectious": 10, "mortality": 0.096, "emoji": "🫁"},
    "Monkeypox":          {"R0": 1.8,  "incubation": 12, "infectious": 14, "mortality": 0.035, "emoji": "🔴"},
    "MERS":               {"R0": 0.7,  "incubation": 5,  "infectious": 11, "mortality": 0.344, "emoji": "🐪"},
    "Ebola":              {"R0": 2.0,  "incubation": 8,  "infectious": 10, "mortality": 0.50,  "emoji": "💀"},
    "Nipah":              {"R0": 0.5,  "incubation": 14, "infectious": 9,  "mortality": 0.75,  "emoji": "🦇"},
    "Measles":            {"R0": 15.0, "incubation": 10, "infectious": 8,  "mortality": 0.002, "emoji": "⚡"},
}


# ==================== SEIR ENGINE ====================
def run_seir(N, beta, sigma, gamma, days, interventions):
    """
    Deterministic SEIR simulation.
    Interventions: { mask: bool, school: bool, vaccine: bool }
    """
    S = float(N) * 0.998
    E = float(N) * 0.001
    I = float(N) * 0.001
    R = 0.0
    mortality = interventions.get("mortality_rate", 0.02)

    result = {"S": [], "E": [], "I": [], "R": [], "Rt": [], "deaths": []}
    total_deaths = 0.0
    icu_cap = max(10, int(N * 0.0012))

    for _ in range(days):
        eff_beta = beta
        if interventions.get("mask"):    eff_beta *= 0.60
        if interventions.get("school"):  eff_beta *= 0.72

        if interventions.get("vaccine"):
            vacc = S * 0.012
            S = max(0.0, S - vacc)
            R += vacc

        new_exp = eff_beta * S * I / N
        new_inf = sigma * E
        new_rec = gamma * I
        new_dead = new_rec * mortality

        S = max(0.0, S - new_exp)
        E = max(0.0, E + new_exp - new_inf)
        I = max(0.0, I + new_inf - new_rec)
        R = min(float(N), R + new_rec - new_dead)
        total_deaths += new_dead

        Rt = eff_beta / gamma * (S / N) if N > 0 else 0

        result["S"].append(round(S))
        result["E"].append(round(E))
        result["I"].append(round(I))
        result["R"].append(round(R))
        result["Rt"].append(round(Rt, 3))
        result["deaths"].append(round(total_deaths))

    return result


# ==================== AI RULE AGENT ====================
ACTIONS = ["No Action", "Mask Mandate", "School Closure", "Mask + School", "Vaccination Drive"]

def agent_decide(infected_ratio, hosp_load):
    """Smart rule-based epidemic control agent."""
    if infected_ratio > 0.30 or hosp_load > 0.8:
        return 4
    elif infected_ratio > 0.20:
        return 3
    elif infected_ratio > 0.10:
        return 2
    elif infected_ratio > 0.05:
        return 1
    return 0

def run_ai_seir(N, beta, sigma, gamma, days, mortality):
    """SEIR with per-day AI policy decisions."""
    S, E, I, R = float(N)*0.998, float(N)*0.001, float(N)*0.001, 0.0
    icu_cap = max(10, int(N * 0.0012))
    result = {"S": [], "E": [], "I": [], "R": [], "Rt": [], "deaths": []}
    action_history = []
    total_deaths = 0.0

    for _ in range(days):
        inf_ratio = I / N
        hosp_load = (I * 0.05) / icu_cap
        act = agent_decide(inf_ratio, hosp_load)
        action_history.append(ACTIONS[act])

        eff_beta = beta
        if act >= 1: eff_beta *= 0.60
        if act >= 2: eff_beta *= 0.72
        if act >= 4:
            vacc = S * 0.012
            S = max(0.0, S - vacc)
            R += vacc

        new_exp  = eff_beta * S * I / N
        new_inf  = sigma * E
        new_rec  = gamma * I
        new_dead = new_rec * mortality

        S = max(0.0, S - new_exp)
        E = max(0.0, E + new_exp - new_inf)
        I = max(0.0, I + new_inf - new_rec)
        R = min(float(N), R + new_rec - new_dead)
        total_deaths += new_dead

        Rt = eff_beta / gamma * (S / N) if N > 0 else 0
        result["S"].append(round(S))
        result["E"].append(round(E))
        result["I"].append(round(I))
        result["R"].append(round(R))
        result["Rt"].append(round(Rt, 3))
        result["deaths"].append(round(total_deaths))

    return result, action_history


# ==================== HOSPITAL MODEL ====================
def hospital_metrics(I_series, N, mortality):
    icu_cap = max(10, int(N * 0.0012))
    loads   = [(i * 0.05) / icu_cap for i in I_series]
    peak    = max(loads) * 100 if loads else 0
    overflow_days = sum(1 for l in loads if l >= 1.0)
    collapse_days = sum(1 for l in loads if l >= 1.5)

    if peak > 150:   status, mult = "🔴 Collapsed",   2.2
    elif peak > 100: status, mult = "🟠 Overwhelmed",  1.6
    elif peak > 70:  status, mult = "🟡 Stressed",     1.25
    else:            status, mult = "🟢 Normal",        1.0

    return {
        "icu_capacity":      icu_cap,
        "peak_icu_pct":      round(peak, 1),
        "overflow_days":     overflow_days,
        "collapse_days":     collapse_days,
        "status":            status,
        "daily_icu_pct":     [round(l * 100, 1) for l in loads],
        "mortality_mult":    mult,
    }


# ==================== FORECAST ====================
def epidemic_forecast(I_series, days_ahead=14):
    n = len(I_series)
    if n < 5:
        return None

    window = min(12, n)
    xs = list(range(n - window, n))
    ys = I_series[-window:]

    x_m = sum(xs) / len(xs)
    y_m = sum(ys) / len(ys)
    num = sum((x - x_m) * (y - y_m) for x, y in zip(xs, ys))
    den = sum((x - x_m) ** 2 for x in xs) or 1
    slope = num / den
    intercept = y_m - slope * x_m

    residuals = [abs(ys[i] - (slope * xs[i] + intercept)) for i in range(len(xs))]
    std_r = max(1.0, sum(residuals) / len(residuals))

    future = list(range(n, n + days_ahead))
    fc = [max(0, round(slope * x + intercept)) for x in future]
    up = [round(f + std_r * (1 + j * 0.25)) for j, f in enumerate(fc)]
    lo = [max(0, round(f - std_r * (1 + j * 0.25))) for j, f in enumerate(fc)]

    return {
        "future_days":    future,
        "forecast":       fc,
        "upper":          up,
        "lower":          lo,
        "trend":          "declining" if slope < 0 else "rising",
        "peak_forecast":  max(fc) if fc else 0,
        "days_ahead":     days_ahead,
    }


# ==================== ECONOMIC MODEL ====================
def economic_impact(I_series, R_series, N, days, interventions, mortality):
    ever_infected   = (max(R_series) + max(I_series)) if I_series else 0
    hospitalized    = int(ever_infected * 0.15)
    icu_patients    = int(ever_infected * 0.05)
    deaths          = int(ever_infected * mortality)

    healthcare_cost = hospitalized * 7 * 4_000 + icu_patients * 4 * 15_000
    prod_loss       = int(ever_infected * 10 * 350)
    policy_cost     = 0
    if interventions.get("mask"):    policy_cost += int(0.002 * days * N * 500)
    if interventions.get("school"):  policy_cost += int(0.005 * days * N * 500)
    if interventions.get("vaccine"): policy_cost += int(0.001 * days * N * 500)

    return {
        "deaths":           deaths,
        "ever_infected":    int(ever_infected),
        "healthcare_cost":  healthcare_cost,
        "productivity_loss":prod_loss,
        "policy_cost":      policy_cost,
        "total_cost":       healthcare_cost + prod_loss + policy_cost,
    }


# ==================== COMPARISON ====================
POLICIES = {
    "No Intervention":  {},
    "Masks Only":       {"mask": True},
    "School Closure":   {"school": True},
    "Vaccination Only": {"vaccine": True},
    "Full Intervention":{"mask": True, "school": True, "vaccine": True},
}

def run_comparison(N, beta, sigma, gamma, days, mortality):
    baseline_deaths = None
    comparison = {}

    for name, policy in POLICIES.items():
        seir = run_seir(N, beta, sigma, gamma, days, {**policy, "mortality_rate": mortality})
        hosp = hospital_metrics(seir["I"], N, mortality)
        econ = economic_impact(seir["I"], seir["R"], N, days, policy, mortality)

        if baseline_deaths is None:
            baseline_deaths = econ["deaths"]

        econ["deaths_averted"] = max(0, baseline_deaths - econ["deaths"])
        comparison[name] = {"seir": seir, "hospital": hosp, "economic": econ}

    return comparison


# ==================== HANDLER ====================
class handler(BaseHTTPRequestHandler):

    def _cors_headers(self):
        self.send_header("Access-Control-Allow-Origin",  "*")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def do_OPTIONS(self):
        self.send_response(200)
        self._cors_headers()
        self.end_headers()

    def do_POST(self):
        try:
            length   = int(self.headers.get("Content-Length", 0))
            body     = json.loads(self.rfile.read(length))

            # ---- Parse request ----
            virus_name   = body.get("virus", "COVID-19")
            N            = int(body.get("population", 10_000))
            days         = int(body.get("days", 60))
            mode         = body.get("mode", "manual")           # manual | ai | compare
            interventions= body.get("interventions", {})
            custom       = body.get("custom_params", {})

            # ---- Virus params ----
            if custom.get("enabled"):
                R0        = float(custom.get("R0", 2.5))
                incub     = float(custom.get("incubation", 5))
                infect    = float(custom.get("infectious", 7))
                mortality = float(custom.get("mortality", 0.02))
            else:
                vc        = VIRUS_CONFIGS.get(virus_name, VIRUS_CONFIGS["COVID-19"])
                R0        = vc["R0"];  incub = vc["incubation"]
                infect    = vc["infectious"]; mortality = vc["mortality"]

            sigma = 1.0 / max(incub,  0.1)
            gamma = 1.0 / max(infect, 0.1)
            beta  = R0 * gamma

            # ---- Run simulation ----
            if mode == "compare":
                comparison = run_comparison(N, beta, sigma, gamma, days, mortality)
                resp = {"mode": "compare", "comparison": comparison,
                        "virus": virus_name, "N": N, "days": days}

            elif mode == "ai":
                seir, actions = run_ai_seir(N, beta, sigma, gamma, days, mortality)
                hosp  = hospital_metrics(seir["I"], N, mortality)
                fore  = epidemic_forecast(seir["I"])
                econ  = economic_impact(seir["I"], seir["R"], N, days, {}, mortality)
                resp  = {"mode": "ai", "seir": seir, "hospital": hosp,
                         "forecast": fore, "economic": econ,
                         "action_history": actions,
                         "virus": virus_name, "N": N, "days": days,
                         "R0": R0, "mortality": mortality}

            else:  # manual
                interventions["mortality_rate"] = mortality
                seir = run_seir(N, beta, sigma, gamma, days, interventions)
                hosp = hospital_metrics(seir["I"], N, mortality)
                fore = epidemic_forecast(seir["I"])
                econ = economic_impact(seir["I"], seir["R"], N, days, interventions, mortality)
                resp = {"mode": "manual", "seir": seir, "hospital": hosp,
                        "forecast": fore, "economic": econ,
                        "virus": virus_name, "N": N, "days": days,
                        "R0": R0, "mortality": mortality}

            self._respond(200, resp)

        except Exception as exc:
            self._respond(500, {"error": str(exc)})

    def _respond(self, code, data):
        body = json.dumps(data).encode()
        self.send_response(code)
        self.send_header("Content-Type",   "application/json")
        self.send_header("Content-Length", str(len(body)))
        self._cors_headers()
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass  # silence access logs
