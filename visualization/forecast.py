"""
14-Day Epidemic Forecasting for EpiControl AI
Uses polynomial regression + numpy to forecast future infection trends
with confidence intervals. No extra dependencies required.
"""

import numpy as np
import plotly.graph_objects as go
from plotly.subplots import make_subplots


def forecast_epidemic(metrics, forecast_days=14):
    """
    Forecast next N days of epidemic using polynomial regression.

    Args:
        metrics: Simulation metrics dict with 'overall' SEIR data
        forecast_days: Number of days to forecast

    Returns:
        dict with forecast arrays and confidence bounds
    """
    infected_series = np.array(metrics["overall"]["I"], dtype=float)
    recovered_series = np.array(metrics["overall"]["R"], dtype=float)
    susceptible_series = np.array(metrics["overall"]["S"], dtype=float)

    n = len(infected_series)
    if n < 5:
        return None

    days = np.arange(n)
    future_days = np.arange(n, n + forecast_days)

    def fit_and_forecast(series, degree=4):
        """Fit polynomial and forecast with confidence bounds."""
        # Use last portion of data for fitting (more relevant recent trend)
        window = min(n, max(10, n // 2))
        x_fit = days[-window:]
        y_fit = series[-window:]

        # Fit polynomial
        try:
            coeffs = np.polyfit(x_fit, y_fit, deg=min(degree, len(x_fit) - 1))
            poly = np.poly1d(coeffs)

            # Forecast
            forecast = poly(future_days)

            # Clip to non-negative values
            forecast = np.clip(forecast, 0, series.max() * 1.5)

            # Residuals for confidence interval
            residuals = y_fit - poly(x_fit)
            std_resid = np.std(residuals)

            # Growing uncertainty over forecast horizon
            uncertainty_growth = np.linspace(1.0, 2.5, forecast_days)
            ci_width = std_resid * uncertainty_growth * 1.645  # 90% CI

            upper = np.clip(forecast + ci_width, 0, None)
            lower = np.clip(forecast - ci_width, 0, None)

            return forecast, upper, lower

        except np.linalg.LinAlgError:
            flat = np.full(forecast_days, series[-1])
            return flat, flat * 1.1, flat * 0.9

    infected_forecast, inf_upper, inf_lower = fit_and_forecast(infected_series, degree=4)
    recovered_forecast, rec_upper, rec_lower = fit_and_forecast(recovered_series, degree=3)
    susceptible_forecast, sus_upper, sus_lower = fit_and_forecast(susceptible_series, degree=3)

    return {
        "forecast_days": forecast_days,
        "start_day": n,
        "future_days": future_days.tolist(),
        "infected": {
            "forecast": infected_forecast.tolist(),
            "upper": inf_upper.tolist(),
            "lower": inf_lower.tolist(),
        },
        "recovered": {
            "forecast": recovered_forecast.tolist(),
            "upper": rec_upper.tolist(),
            "lower": rec_lower.tolist(),
        },
        "susceptible": {
            "forecast": susceptible_forecast.tolist(),
            "upper": sus_upper.tolist(),
            "lower": sus_lower.tolist(),
        },
        "peak_forecast_infected": int(max(infected_forecast)),
        "forecast_trend": "declining" if infected_forecast[-1] < infected_forecast[0] else "rising",
    }


def plot_forecast(metrics, forecast_data, title="14-Day Epidemic Forecast"):
    """
    Create a plotly figure showing historical SEIR + forecast zone.

    Args:
        metrics: Historical simulation metrics
        forecast_data: Output from forecast_epidemic()
        title: Chart title

    Returns:
        Plotly Figure
    """
    if forecast_data is None:
        return None

    n = forecast_data["start_day"]
    historical_days = list(range(n))
    future_days = forecast_data["future_days"]
    all_days = historical_days + future_days

    fig = go.Figure()

    # Historical SEIR
    fig.add_trace(go.Scatter(
        x=historical_days,
        y=metrics["overall"]["I"],
        name="Infected (Historical)",
        line=dict(color="#ef4444", width=3),
        mode="lines"
    ))

    fig.add_trace(go.Scatter(
        x=historical_days,
        y=metrics["overall"]["R"],
        name="Recovered (Historical)",
        line=dict(color="#22c55e", width=2),
        mode="lines"
    ))

    fig.add_trace(go.Scatter(
        x=historical_days,
        y=metrics["overall"]["S"],
        name="Susceptible (Historical)",
        line=dict(color="#3b82f6", width=2),
        mode="lines",
        visible="legendonly"
    ))

    # Forecast - Infected with CI
    fig.add_trace(go.Scatter(
        x=future_days + future_days[::-1],
        y=forecast_data["infected"]["upper"] + forecast_data["infected"]["lower"][::-1],
        fill="toself",
        fillcolor="rgba(239,68,68,0.15)",
        line=dict(color="rgba(0,0,0,0)"),
        name="Infected 90% CI",
        showlegend=True
    ))

    fig.add_trace(go.Scatter(
        x=future_days,
        y=forecast_data["infected"]["forecast"],
        name="Infected (Forecast)",
        line=dict(color="#ef4444", width=3, dash="dot"),
        mode="lines"
    ))

    # Forecast - Recovered with CI
    fig.add_trace(go.Scatter(
        x=future_days + future_days[::-1],
        y=forecast_data["recovered"]["upper"] + forecast_data["recovered"]["lower"][::-1],
        fill="toself",
        fillcolor="rgba(34,197,94,0.12)",
        line=dict(color="rgba(0,0,0,0)"),
        name="Recovered 90% CI",
        showlegend=True
    ))

    fig.add_trace(go.Scatter(
        x=future_days,
        y=forecast_data["recovered"]["forecast"],
        name="Recovered (Forecast)",
        line=dict(color="#22c55e", width=2, dash="dot"),
        mode="lines"
    ))

    # Vertical separator line
    fig.add_vline(
        x=n - 0.5,
        line_dash="dash",
        line_color="rgba(255,255,255,0.6)",
        annotation_text="📅 Forecast Begins",
        annotation_position="top right",
        annotation_font_color="#a78bfa"
    )

    # Shaded forecast region
    fig.add_vrect(
        x0=n - 0.5,
        x1=future_days[-1],
        fillcolor="rgba(167,139,250,0.06)",
        line_width=0,
        annotation_text="Forecast Zone (14 days)",
        annotation_position="top left",
        annotation_font_color="#a78bfa",
        annotation_font_size=12
    )

    trend_emoji = "📉" if forecast_data["forecast_trend"] == "declining" else "📈"
    trend_text = forecast_data["forecast_trend"].title()

    fig.update_layout(
        title=dict(
            text=f"{title} — Trend: {trend_emoji} {trend_text}",
            font=dict(size=18, color="white")
        ),
        xaxis=dict(title="Days", gridcolor="rgba(255,255,255,0.1)", color="white"),
        yaxis=dict(title="Population Count", gridcolor="rgba(255,255,255,0.1)", color="white"),
        plot_bgcolor="rgba(17,24,39,0.9)",
        paper_bgcolor="rgba(17,24,39,0.0)",
        font=dict(color="white"),
        legend=dict(
            bgcolor="rgba(255,255,255,0.1)",
            bordercolor="rgba(255,255,255,0.2)",
            font=dict(color="white")
        ),
        hovermode="x unified",
        height=480,
    )

    return fig
