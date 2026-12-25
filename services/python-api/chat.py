"""
EpiControl AI — Groq AI Chatbot API
Serverless function powering the AI epidemiology assistant.
"""
from http.server import BaseHTTPRequestHandler
import json
import os
import urllib.request
import urllib.error


GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions"

SYSTEM_PROMPT = """You are EpiBot, an expert AI epidemiologist for EpiControl AI — a real-time epidemic simulation and decision support platform.

You help users understand:
- Epidemic simulation results (SEIR models, Rt values, attack rates)
- Policy interventions (masks, school closures, vaccination drives)
- Hospital capacity and ICU overflow risk
- Economic impact of epidemic control measures
- Virus characteristics (COVID-19, Influenza, Ebola, Nipah, Measles, MERS, Monkeypox, SARS)
- 14-day epidemic forecasts and trend analysis

Keep answers concise, data-driven, and actionable. Use emojis sparingly. If given simulation data, reference the specific numbers.
When asked about policies, always mention both health and economic trade-offs.
"""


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
            length = int(self.headers.get("Content-Length", 0))
            body   = json.loads(self.rfile.read(length))

            user_message = body.get("message", "")
            sim_context  = body.get("context", {})    # Optional simulation results
            history      = body.get("history", [])    # Past messages

            api_key = os.environ.get("GROQ_API_KEY", "")
            if not api_key:
                self._respond(500, {"error": "Groq API key not configured"})
                return

            # Build context string from simulation if available
            context_text = ""
            if sim_context:
                virus   = sim_context.get("virus", "")
                N       = sim_context.get("N", 0)
                days    = sim_context.get("days", 0)
                R0      = sim_context.get("R0", 0)
                peak    = sim_context.get("peak_infected", 0)
                deaths  = sim_context.get("deaths", 0)
                hosp_st = sim_context.get("hospital_status", "")
                trend   = sim_context.get("forecast_trend", "")
                context_text = (
                    f"\n\n[SIMULATION CONTEXT]\n"
                    f"Virus: {virus} (R0={R0})\n"
                    f"Population: {N:,} | Duration: {days} days\n"
                    f"Peak Infected: {peak:,} | Deaths: {deaths:,}\n"
                    f"Hospital Status: {hosp_st}\n"
                    f"Forecast Trend: {trend}\n"
                )

            # Build message list
            messages = [{"role": "system", "content": SYSTEM_PROMPT + context_text}]
            for msg in history[-6:]:   # Last 6 turns for context window
                messages.append({"role": msg["role"], "content": msg["content"]})
            messages.append({"role": "user", "content": user_message})

            # Call Groq API
            payload = json.dumps({
                "model": "llama3-8b-8192",
                "messages": messages,
                "max_tokens": 512,
                "temperature": 0.7,
            }).encode()

            req = urllib.request.Request(
                GROQ_API_URL,
                data=payload,
                headers={
                    "Content-Type": "application/json",
                    "Authorization": f"Bearer {api_key}",
                },
                method="POST"
            )

            with urllib.request.urlopen(req, timeout=25) as resp:
                groq_resp = json.loads(resp.read())

            reply = groq_resp["choices"][0]["message"]["content"]
            self._respond(200, {"reply": reply, "model": "llama3-8b-8192"})

        except urllib.error.HTTPError as e:
            err_body = e.read().decode()
            self._respond(502, {"error": f"Groq API error: {e.code}", "detail": err_body})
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
        pass
