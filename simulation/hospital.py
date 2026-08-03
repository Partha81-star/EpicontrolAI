"""
Hospital Capacity Model for EpiControl AI
Models ICU overflow, mortality amplification, and healthcare system stress.
"""

# ICU beds per city (based on MOHFW India data, scaled for simulation)
CITY_ICU_CAPACITY = {
    "Mumbai": 1200,
    "Delhi": 1800,
    "Bangalore": 900,
    "Chennai": 750,
    "Kolkata": 800,
    "Hyderabad": 700,
    "Pune": 650,
    "Ahmedabad": 550,
    "Surat": 400,
    "Jaipur": 380,
    "Custom": 600,  # Default for custom simulations
}

# Fraction of infected who need ICU
ICU_DEMAND_FRACTION = 0.05   # ~5% of active infected need ICU
WARD_DEMAND_FRACTION = 0.15  # ~15% need hospital ward (non-ICU)

# Mortality multiplier thresholds
MORTALITY_THRESHOLDS = {
    "NORMAL":       {"range": (0.0, 0.7),  "multiplier": 1.0,  "label": "🟢 Normal",      "color": "#22c55e"},
    "STRESSED":     {"range": (0.7, 1.0),  "multiplier": 1.25, "label": "🟡 Stressed",    "color": "#eab308"},
    "OVERWHELMED":  {"range": (1.0, 1.5),  "multiplier": 1.6,  "label": "🟠 Overwhelmed", "color": "#f97316"},
    "COLLAPSED":    {"range": (1.5, 9999), "multiplier": 2.2,  "label": "🔴 Collapsed",   "color": "#ef4444"},
}


class HospitalCapacityModel:
    """
    Models healthcare system stress during epidemic simulation.

    Tracks:
    - ICU demand vs capacity
    - Hospital ward demand
    - Overflow days
    - Adjusted mortality rates
    - Daily hospital status
    """

    def __init__(self, city="Custom", population_size=5000, base_icu_capacity=None):
        self.city = city
        self.population_size = population_size

        # Scale ICU capacity proportionally to simulation population
        # Real city ICU beds are for actual population (millions)
        # We scale down to simulation size
        raw_capacity = base_icu_capacity or CITY_ICU_CAPACITY.get(city, 600)
        # Scale: real world has ~12 ICU beds per 100k population (India avg)
        # For simulation, use same ratio
        self.icu_capacity = max(10, int(population_size * 0.0012))  # ~12 per 10k
        self.ward_capacity = max(30, int(population_size * 0.005))  # ~50 per 10k

        # Daily tracking
        self.daily_icu_demand = []
        self.daily_ward_demand = []
        self.daily_icu_load = []    # ratio: demand / capacity
        self.daily_status = []
        self.daily_adjusted_mortality = []
        self.overflow_days = 0
        self.collapse_days = 0
        self.peak_icu_load = 0.0

    def update(self, infected_count, base_mortality_rate):
        """
        Called each simulation day.

        Args:
            infected_count: Number of currently infected agents
            base_mortality_rate: Virus base mortality rate

        Returns:
            dict with status, adjusted mortality, icu_load, etc.
        """
        icu_demand = int(infected_count * ICU_DEMAND_FRACTION)
        ward_demand = int(infected_count * WARD_DEMAND_FRACTION)

        icu_load = icu_demand / max(self.icu_capacity, 1)
        ward_load = ward_demand / max(self.ward_capacity, 1)

        # Determine status
        status_key = self._get_status(icu_load)
        status_info = MORTALITY_THRESHOLDS[status_key]
        adjusted_mortality = base_mortality_rate * status_info["multiplier"]

        # Track overflow
        if icu_load >= 1.0:
            self.overflow_days += 1
        if icu_load >= 1.5:
            self.collapse_days += 1
        if icu_load > self.peak_icu_load:
            self.peak_icu_load = icu_load

        # Record
        self.daily_icu_demand.append(icu_demand)
        self.daily_ward_demand.append(ward_demand)
        self.daily_icu_load.append(round(icu_load, 3))
        self.daily_status.append(status_info["label"])
        self.daily_adjusted_mortality.append(adjusted_mortality)

        return {
            "status": status_key,
            "label": status_info["label"],
            "color": status_info["color"],
            "icu_demand": icu_demand,
            "icu_capacity": self.icu_capacity,
            "icu_load_pct": round(icu_load * 100, 1),
            "ward_demand": ward_demand,
            "ward_capacity": self.ward_capacity,
            "adjusted_mortality": adjusted_mortality,
            "overflow_days": self.overflow_days,
        }

    def _get_status(self, icu_load):
        for key, info in MORTALITY_THRESHOLDS.items():
            low, high = info["range"]
            if low <= icu_load < high:
                return key
        return "COLLAPSED"

    def get_summary(self):
        """Return summary statistics for display."""
        if not self.daily_icu_load:
            return {}

        return {
            "peak_icu_load_pct": round(self.peak_icu_load * 100, 1),
            "icu_capacity": self.icu_capacity,
            "ward_capacity": self.ward_capacity,
            "overflow_days": self.overflow_days,
            "collapse_days": self.collapse_days,
            "avg_icu_load_pct": round(sum(self.daily_icu_load) / len(self.daily_icu_load) * 100, 1),
            "daily_icu_load": self.daily_icu_load,
            "daily_status": self.daily_status,
            "daily_icu_demand": self.daily_icu_demand,
        }

    def get_current_status(self):
        """Return the most recent status."""
        if self.daily_status:
            return {
                "label": self.daily_status[-1],
                "icu_load_pct": round(self.daily_icu_load[-1] * 100, 1) if self.daily_icu_load else 0,
            }
        return {"label": "🟢 Normal", "icu_load_pct": 0}
