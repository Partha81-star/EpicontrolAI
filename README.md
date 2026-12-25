# EpiControl AI

Simulate how a virus moves through an Indian city, test masks, school closures, isolation and vaccines against it, and let an AI planner find the response that saves the most lives for the money.

Built by Team Neural Mavericks for the PRAKALP 2026 hackathon.

- **Live web app:** [epicontrolai.vercel.app](https://epicontrolai.vercel.app)
- **Streamlit dashboard (original):** [apicontrolai.streamlit.app](https://apicontrolai.streamlit.app/)

---

## What you can do

**The Lab** (`/lab`)
- Pick one of eight pathogens (COVID-19, H1N1, SARS-like, Mpox, MERS, Ebola, Nipah, Measles) or design your own by R₀, incubation, infectious period, fatality and hospitalisation rate.
- Simulate a town of 10,000, a district of 5 lakh, any of 20 Indian cities at real metro population, or a custom size, with a chosen number of ICU beds per 1,000 people.
- Switch measures on yourself and pick the day they start, or hand control to the **AI planner**.
- Results update instantly as you move a slider. Replay the outbreak day by day; every chart and number follows the playhead.
- **Compare policies:** six strategies side by side, plus all 16 combinations of measures on a deaths-versus-cost chart with the efficient frontier.
- **Cost of delay:** the same policy started on day 0, 7, 14, 21, 28 and 42, and the lives each week of waiting costs.
- Share any scenario as a link, download the day-by-day data as CSV, or print a report.
- **EpiBot** answers questions about your current run. It uses a Groq-hosted LLM when a key is configured and a built-in guide otherwise.

**The outbreak map** (`/spread`)
- Seed an outbreak in any of 20 Indian cities and watch it travel along the busiest routes in 3D.
- See the day it reaches each city, and how many days a travel restriction buys.

**The landing page** (`/`)
- A 3D virion whose shape follows an R₀ dial, with a live epidemic curve.
- A petri dish of 420 people where you can switch measures on while the outbreak runs.

---

## How the model works

**Compartments.** A deterministic S → E → I → R/D model with a vaccinated compartment V, integrated in four sub-steps per day (`lib/epi.js`). Transmission rate β = R₀ / infectious period.

**Interventions.** Masks cut transmission by 40%, school closure by 28%, test-and-isolate by 30% (they multiply together). A vaccination drive immunises 1.2% of susceptible people per day. Each measure has a daily cost per person: ₹2, ₹45, ₹12 and ₹8 respectively.

**Hospitals.** A share of active cases needs an ICU bed (one third of the pathogen's hospitalisation rate). When demand passes capacity, patients without a bed die at twice the normal fatality rate, so overflow shows up directly in the death count.

**AI planner.** Model-predictive control. Every 7 days it simulates all 16 combinations of the four measures 42 days ahead from the current state and keeps the one with the lowest total cost: hospital care + lost earnings + measure costs + a switching penalty + deaths × a value per life that the user sets. Each decision is shown with its projected deaths and cost, and the projection for doing nothing.

**Forecast.** The scenario continues for 14 days under the current policy, with a band for transmission 15% lower or higher.

**Economics.** Ward care ₹4,000/day for 7 days, ICU ₹15,000/day for 10 days, 10 working days lost per infection at ₹350/day, plus measure costs.

**Outbreak map.** One SEIR model per city (`lib/spread.js`), coupled by a gravity travel network (weight ∝ population^0.8 / distance^1.6). Local spread starts only once at least one whole infected person has arrived, which stands in for the first imported case.

The model is for education and planning exercises, not clinical decisions.

---

## Run the web app locally

Requires Node.js 18 or later.

```bash
git clone https://github.com/Partha81-star/EpicontrolAI.git
cd EpicontrolAI
npm install
npm run dev
```

Open http://localhost:3000.

EpiBot works without any key. To use a language model, create `.env.local`:

```bash
GROQ_API_KEY=your_key_here
# optional, defaults to llama-3.3-70b-versatile
GROQ_MODEL=llama-3.3-70b-versatile
```

## Deploy

The repository is ready for Vercel: import it, keep the detected Next.js settings, and optionally add `GROQ_API_KEY` as an environment variable. `vercel.json` configures the API routes, and `.vercelignore` keeps the Python code out of the deployment.

---

## API

`GET /api/simulate` returns the pathogen and intervention lists.

`POST /api/simulate`

```json
{
  "pathogen": "covid19",
  "N": 7200000,
  "days": 180,
  "mode": "manual",
  "policy": { "mask": true, "isolate": true },
  "startDay": 0,
  "icuPerThousand": 1.2
}
```

`mode` is `manual`, `ai` (add `lifeValue` in ₹) or `compare`. Pass `custom: { enabled: true, R0, incubation, infectious, cfr, hosp }` to use your own pathogen. The response holds the daily series, summary, economics, forecast, AI decisions, cost of delay and the efficient policy combinations. The older request shape (`virus`, `population`, `interventions`) is still accepted.

`POST /api/chat` with `{ "message": "...", "context": { ... } }` returns `{ reply, source }`, where `source` is `groq` or `offline`.

---

## Project structure

```
pages/
  index.js              Landing page
  lab.js                The Lab
  spread.js             Outbreak map
  api/simulate.js       Simulation API
  api/chat.js           EpiBot API
components/
  charts/LabCharts.js   Chart.js charts with a playback cursor
  lab/                  Lab controls and AI decision panel
  three/                3D virion hero, ambient background, outbreak map
  PetriDish.js          Agent-based simulation
  EpiBot.js             Chat panel
lib/
  epi.js                Epidemic engine and AI planner
  spread.js             Multi-city travel model
  places.js             Indian cities and populations
  epibot.js             Offline EpiBot answers
  three/virion.js       Shaders and render loop
styles/globals.css      Design system
services/python-api/    Original Python serverless handlers (reference)

app.py, chatbot.py, rl/, simulation/, symptom_prediction/, visualization/
                        Streamlit dashboard with the Q-learning and DQN agents
```

---

## Streamlit dashboard

The original dashboard runs an agent-based SEIR model with a Q-learning agent, mutation tracking and symptom prediction.

```bash
python -m venv .venv
.venv\Scripts\activate        # Windows
# source .venv/bin/activate   # macOS/Linux
pip install -r requirements.txt
streamlit run app.py
```

It imports an `env/` package (SEIR engine, population, policies, mutation, cities) that is not in this repository. An old `.gitignore` rule hid it on Windows; that rule is fixed, so the folder can be committed from the machine that has it.

To train the Q-learning agent: `python rl/train.py` (saves `rl/q_table_covid19.pkl`).

---

## Team

**Team Neural Mavericks**, PRAKALP 2026, Hope Foundation's I²IT, Pune
- Parth Bhad (parthbhad2@gmail.com)
- Yugraj Mangate
- Aaditya Hingmire
- Manasvi Yeole

## License

Educational use, created for the PRAKALP 2026 hackathon.
