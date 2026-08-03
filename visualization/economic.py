"""
Economic Impact Dashboard for EpiControl AI
Calculates GDP loss, healthcare costs, job losses, and generates
a Pareto frontier plot (deaths vs economic cost) for all policies.
"""

import numpy as np
import plotly.graph_objects as go
import plotly.express as px


# India GDP per capita daily (approx ₹500/day in 2024)
INDIA_GDP_PER_CAPITA_DAILY_INR = 500
# ICU bed daily cost (India private hospital avg)
ICU_DAILY_COST_INR = 15_000
# Ward bed daily cost
WARD_DAILY_COST_INR = 4_000
# Average daily wage (India informal sector)
DAILY_WAGE_INR = 350

# Policy economic multipliers (fraction of GDP loss per day active)
POLICY_GDPLOSS = {
    "mask_mandate": 0.002,        # 0.2% GDP loss per day
    "school_closure": 0.005,      # 0.5% GDP loss per day (childcare, edu disruption)
    "vaccination": 0.001,         # 0.1% GDP loss per day (logistics overhead)
    "full_lockdown": 0.018,       # 1.8% GDP loss per day (not current policy but reference)
}


def calculate_economic_impact(
    metrics,
    policy,
    days,
    population_size,
    virus_config,
    hospital_model=None
):
    """
    Calculate comprehensive economic impact of a policy.

    Returns a dict with all economic metrics.
    """
    mortality_rate = virus_config.get("mortality_rate", 0.02)

    # Calculate infected totals
    I_series = metrics["overall"]["I"]
    R_series = metrics["overall"]["R"]
    E_series = metrics["overall"]["E"]

    total_ever_infected = max(R_series) + max(I_series) if I_series else 0
    peak_infected = max(I_series) if I_series else 0
    total_deaths = int(total_ever_infected * mortality_rate)
    total_hospitalized = int(total_ever_infected * 0.15)
    total_icu = int(total_ever_infected * 0.05)

    # ---- HEALTHCARE COSTS ----
    avg_hospital_days = 7
    avg_icu_days = 4
    healthcare_cost = (
        total_hospitalized * avg_hospital_days * WARD_DAILY_COST_INR +
        total_icu * avg_icu_days * ICU_DAILY_COST_INR
    )

    # ---- PRODUCTIVITY LOSS ----
    # Workers who can't work when infected (avg 10 sick days)
    avg_sick_days = 10
    productivity_loss = total_ever_infected * avg_sick_days * DAILY_WAGE_INR

    # ---- POLICY COSTS ----
    policy_cost = 0
    policy_days = days
    if policy.get("mask_mandate"):
        policy_cost += POLICY_GDPLOSS["mask_mandate"] * policy_days * population_size * INDIA_GDP_PER_CAPITA_DAILY_INR
    if policy.get("school_closure"):
        policy_cost += POLICY_GDPLOSS["school_closure"] * policy_days * population_size * INDIA_GDP_PER_CAPITA_DAILY_INR
    if policy.get("vaccination"):
        policy_cost += POLICY_GDPLOSS["vaccination"] * policy_days * population_size * INDIA_GDP_PER_CAPITA_DAILY_INR

    total_cost = healthcare_cost + productivity_loss + policy_cost
    cost_per_death_averted = 0  # Calculated in comparison

    return {
        "total_cost_inr": int(total_cost),
        "healthcare_cost_inr": int(healthcare_cost),
        "productivity_loss_inr": int(productivity_loss),
        "policy_cost_inr": int(policy_cost),
        "total_deaths": total_deaths,
        "total_hospitalized": total_hospitalized,
        "total_icu": total_icu,
        "peak_infected": int(peak_infected),
        "cost_per_death_averted": 0,
    }


def calculate_comparison_economics(comparison_results, days, population_size, virus_config):
    """
    Calculate economic data for all 5 policy strategies.
    Returns data for Pareto chart.
    """
    policy_map = {
        "No Intervention":  {"mask_mandate": False, "school_closure": False, "vaccination": False},
        "Masks Only":       {"mask_mandate": True,  "school_closure": False, "vaccination": False},
        "School Closure":   {"mask_mandate": False, "school_closure": True,  "vaccination": False},
        "Vaccination Only": {"mask_mandate": False, "school_closure": False, "vaccination": True},
        "Full Intervention":{"mask_mandate": True,  "school_closure": True,  "vaccination": True},
    }

    economic_data = {}
    for policy_name, result in comparison_results.items():
        policy = policy_map.get(policy_name, {})
        econ = calculate_economic_impact(
            result["metrics"], policy, days, population_size, virus_config
        )
        economic_data[policy_name] = econ

    # Calculate deaths averted (vs No Intervention baseline)
    baseline_deaths = economic_data.get("No Intervention", {}).get("total_deaths", 1)
    for name, data in economic_data.items():
        deaths_averted = max(0, baseline_deaths - data["total_deaths"])
        data["deaths_averted"] = deaths_averted
        if deaths_averted > 0:
            data["cost_per_death_averted"] = int(data["total_cost_inr"] / deaths_averted)
        else:
            data["cost_per_death_averted"] = 0

    return economic_data


def plot_pareto_frontier(economic_data, title="Policy Pareto Frontier: Lives vs Economy"):
    """
    Plot Pareto frontier: Deaths (y) vs Economic Cost (x) for each policy.
    Best policies are closest to bottom-left corner.
    """
    policy_names = list(economic_data.keys())
    costs = [economic_data[p]["total_cost_inr"] / 1_00_000 for p in policy_names]  # in lakhs
    deaths = [economic_data[p]["total_deaths"] for p in policy_names]

    colors = ["#ef4444", "#f97316", "#eab308", "#22c55e", "#3b82f6"]

    fig = go.Figure()

    for i, name in enumerate(policy_names):
        fig.add_trace(go.Scatter(
            x=[costs[i]],
            y=[deaths[i]],
            mode="markers+text",
            name=name,
            text=[f"  {name}"],
            textposition="middle right",
            textfont=dict(color="white", size=11),
            marker=dict(
                size=22,
                color=colors[i % len(colors)],
                line=dict(color="white", width=2),
                symbol="circle"
            ),
            hovertemplate=(
                f"<b>{name}</b><br>"
                f"Economic Cost: ₹{costs[i]:.1f}L<br>"
                f"Deaths: {deaths[i]}<br>"
                f"Deaths Averted: {economic_data[name]['deaths_averted']}<extra></extra>"
            )
        ))

    # Add Pareto frontier line (connect non-dominated points)
    sorted_pts = sorted(zip(costs, deaths, policy_names), key=lambda x: x[0])
    pareto_x, pareto_y = [], []
    min_deaths_so_far = float("inf")
    for c, d, _ in sorted_pts:
        if d <= min_deaths_so_far:
            pareto_x.append(c)
            pareto_y.append(d)
            min_deaths_so_far = d

    if len(pareto_x) > 1:
        fig.add_trace(go.Scatter(
            x=pareto_x, y=pareto_y,
            mode="lines",
            name="Pareto Frontier",
            line=dict(color="rgba(167,139,250,0.6)", width=2, dash="dash"),
            showlegend=True
        ))

    # Best zone annotation
    fig.add_annotation(
        x=min(costs) * 0.9,
        y=min(deaths) * 0.85,
        text="✅ Optimal Zone",
        showarrow=False,
        font=dict(color="#a78bfa", size=13),
    )

    fig.update_layout(
        title=dict(
            text=title,
            font=dict(size=17, color="white")
        ),
        xaxis=dict(
            title="Total Economic Cost (₹ Lakhs)",
            gridcolor="rgba(255,255,255,0.1)",
            color="white"
        ),
        yaxis=dict(
            title="Estimated Deaths",
            gridcolor="rgba(255,255,255,0.1)",
            color="white"
        ),
        plot_bgcolor="rgba(17,24,39,0.9)",
        paper_bgcolor="rgba(17,24,39,0.0)",
        font=dict(color="white"),
        legend=dict(
            bgcolor="rgba(255,255,255,0.1)",
            bordercolor="rgba(255,255,255,0.2)",
            font=dict(color="white")
        ),
        height=420,
        annotations=[
            dict(
                text="← Better (fewer deaths, lower cost)",
                xref="paper", yref="paper",
                x=0.02, y=0.02,
                showarrow=False,
                font=dict(color="rgba(255,255,255,0.5)", size=11)
            )
        ]
    )

    return fig


def plot_economic_breakdown(economic_data, title="Economic Impact by Policy"):
    """Stacked bar chart of economic costs by category."""
    policy_names = list(economic_data.keys())
    healthcare = [economic_data[p]["healthcare_cost_inr"] / 1_00_000 for p in policy_names]
    productivity = [economic_data[p]["productivity_loss_inr"] / 1_00_000 for p in policy_names]
    policy_cost = [economic_data[p]["policy_cost_inr"] / 1_00_000 for p in policy_names]

    fig = go.Figure(data=[
        go.Bar(name="Healthcare Cost", x=policy_names, y=healthcare, marker_color="#ef4444"),
        go.Bar(name="Productivity Loss", x=policy_names, y=productivity, marker_color="#f97316"),
        go.Bar(name="Policy Overhead", x=policy_names, y=policy_cost, marker_color="#3b82f6"),
    ])

    fig.update_layout(
        barmode="stack",
        title=dict(text=title, font=dict(size=17, color="white")),
        xaxis=dict(title="Policy", color="white", gridcolor="rgba(255,255,255,0.1)"),
        yaxis=dict(title="Cost (₹ Lakhs)", color="white", gridcolor="rgba(255,255,255,0.1)"),
        plot_bgcolor="rgba(17,24,39,0.9)",
        paper_bgcolor="rgba(17,24,39,0.0)",
        font=dict(color="white"),
        legend=dict(bgcolor="rgba(255,255,255,0.1)", font=dict(color="white")),
        height=380,
    )

    return fig
