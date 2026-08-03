"""
Report Export Module for EpiControl AI
Generates CSV data exports and PDF summary reports from simulation results.
"""

import io
import csv
import datetime


def generate_csv_bytes(metrics, virus_config, policy_info=None):
    """
    Generate a CSV file (as bytes) from simulation metrics.
    Suitable for st.download_button().

    Args:
        metrics: Simulation metrics dict
        virus_config: Virus configuration dict
        policy_info: Optional dict with policy name and settings

    Returns:
        bytes: CSV content
    """
    output = io.StringIO()
    writer = csv.writer(output)

    # Header
    writer.writerow(["EpiControl AI - Simulation Export"])
    writer.writerow([f"Generated: {datetime.datetime.now().strftime('%Y-%m-%d %H:%M')}"])
    writer.writerow([])

    # Virus info
    writer.writerow(["--- Virus Parameters ---"])
    writer.writerow(["R0", virus_config.get("R0", "N/A")])
    writer.writerow(["Incubation Days", virus_config.get("incubation_days", "N/A")])
    writer.writerow(["Infectious Days", virus_config.get("infectious_days", "N/A")])
    writer.writerow(["Mortality Rate", f"{virus_config.get('mortality_rate', 0)*100:.2f}%"])
    writer.writerow([])

    if policy_info:
        writer.writerow(["--- Policy Applied ---"])
        for k, v in policy_info.items():
            writer.writerow([k, v])
        writer.writerow([])

    # SEIR Day-by-day data
    writer.writerow(["--- Daily SEIR Data ---"])
    writer.writerow(["Day", "Susceptible", "Exposed", "Infected", "Recovered",
                     "Children_I", "Adults_I", "Rt", "Incidence_per_100k"])

    n = len(metrics["overall"]["S"])
    rt_series = metrics.get("Rt", [0] * n)
    incidence_series = metrics.get("incidence_rate", [0] * n)

    for i in range(n):
        row = [
            i,
            metrics["overall"]["S"][i],
            metrics["overall"]["E"][i],
            metrics["overall"]["I"][i],
            metrics["overall"]["R"][i],
            metrics["children"]["I"][i] if i < len(metrics["children"]["I"]) else 0,
            metrics["adults"]["I"][i] if i < len(metrics["adults"]["I"]) else 0,
            round(rt_series[i], 4) if i < len(rt_series) else 0,
            round(incidence_series[i], 2) if i < len(incidence_series) else 0,
        ]
        writer.writerow(row)

    writer.writerow([])

    # Summary stats
    writer.writerow(["--- Summary Statistics ---"])
    if metrics["overall"]["I"]:
        writer.writerow(["Peak Infected", max(metrics["overall"]["I"])])
        writer.writerow(["Final Recovered", metrics["overall"]["R"][-1]])
        writer.writerow(["Final Susceptible", metrics["overall"]["S"][-1]])
        attack_rate = metrics.get("attack_rate", 0)
        writer.writerow(["Attack Rate", f"{attack_rate*100:.1f}%"])

    output.seek(0)
    return output.getvalue().encode("utf-8")


def generate_pdf_bytes(
    metrics,
    virus_config,
    virus_name,
    policy_info=None,
    economic_data=None,
    hospital_summary=None,
    best_policy=None,
    mode="manual"
):
    """
    Generate a professional PDF report as bytes.
    Falls back to a text-based report if reportlab is not available.

    Returns:
        bytes: PDF or text report content
        str: mime type ("application/pdf" or "text/plain")
    """
    try:
        return _generate_pdf_reportlab(
            metrics, virus_config, virus_name, policy_info,
            economic_data, hospital_summary, best_policy, mode
        ), "application/pdf"
    except ImportError:
        # Fallback: rich text report
        return _generate_text_report(
            metrics, virus_config, virus_name, policy_info,
            economic_data, hospital_summary, best_policy, mode
        ), "text/plain"


def _generate_text_report(metrics, virus_config, virus_name, policy_info,
                           economic_data, hospital_summary, best_policy, mode):
    """Generate a plain-text report when PDF libs unavailable."""
    lines = []
    now = datetime.datetime.now().strftime("%Y-%m-%d %H:%M")

    lines.append("=" * 65)
    lines.append("         EPICONTROL AI — SIMULATION REPORT")
    lines.append("=" * 65)
    lines.append(f"Generated: {now}")
    lines.append(f"Virus: {virus_name}")
    lines.append(f"Mode: {mode.replace('_', ' ').title()}")
    lines.append("")

    lines.append("-" * 65)
    lines.append("VIRUS PARAMETERS")
    lines.append("-" * 65)
    lines.append(f"  R0 (Infectivity):      {virus_config.get('R0', 'N/A')}")
    lines.append(f"  Incubation Period:     {virus_config.get('incubation_days', 'N/A')} days")
    lines.append(f"  Infectious Period:     {virus_config.get('infectious_days', 'N/A')} days")
    lines.append(f"  Mortality Rate:        {virus_config.get('mortality_rate', 0)*100:.2f}%")
    lines.append("")

    if policy_info:
        lines.append("-" * 65)
        lines.append("POLICY APPLIED")
        lines.append("-" * 65)
        for k, v in policy_info.items():
            lines.append(f"  {k}: {v}")
        lines.append("")

    lines.append("-" * 65)
    lines.append("SIMULATION RESULTS")
    lines.append("-" * 65)
    if metrics["overall"]["I"]:
        peak = max(metrics["overall"]["I"])
        final_r = metrics["overall"]["R"][-1]
        final_s = metrics["overall"]["S"][-1]
        total_ever = final_r + max(metrics["overall"]["I"])
        deaths = int(total_ever * virus_config.get("mortality_rate", 0.02))
        attack_rate = metrics.get("attack_rate", 0) * 100
        lines.append(f"  Peak Infected:         {int(peak):,}")
        lines.append(f"  Total Deaths:          {deaths:,}")
        lines.append(f"  Final Recovered:       {int(final_r):,}")
        lines.append(f"  Still Susceptible:     {int(final_s):,}")
        lines.append(f"  Attack Rate:           {attack_rate:.1f}%")

    lines.append("")

    if hospital_summary:
        lines.append("-" * 65)
        lines.append("HEALTHCARE SYSTEM IMPACT")
        lines.append("-" * 65)
        lines.append(f"  Peak ICU Load:         {hospital_summary.get('peak_icu_load_pct', 0):.1f}%")
        lines.append(f"  ICU Capacity:          {hospital_summary.get('icu_capacity', 0)} beds")
        lines.append(f"  Overflow Days:         {hospital_summary.get('overflow_days', 0)}")
        lines.append(f"  System Collapse Days:  {hospital_summary.get('collapse_days', 0)}")
        lines.append("")

    if best_policy:
        lines.append("-" * 65)
        lines.append("RECOMMENDATION")
        lines.append("-" * 65)
        lines.append(f"  Best Strategy: {best_policy}")
        lines.append("  (Based on minimizing total deaths)")
        lines.append("")

    lines.append("-" * 65)
    lines.append("DISCLAIMER")
    lines.append("-" * 65)
    lines.append("  This report is generated by EpiControl AI for educational")
    lines.append("  and research purposes only. Not for clinical use.")
    lines.append("  Sources: WHO, CDC, MOHFW India.")
    lines.append("=" * 65)
    lines.append("         Team Neural Nexus | PRAKALP 2026")
    lines.append("=" * 65)

    return "\n".join(lines).encode("utf-8")


def _generate_pdf_reportlab(metrics, virus_config, virus_name, policy_info,
                              economic_data, hospital_summary, best_policy, mode):
    """Generate PDF using reportlab."""
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
    from reportlab.lib.units import mm
    from reportlab.lib import colors
    from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, HRFlowable
    from reportlab.lib.enums import TA_CENTER, TA_LEFT

    buffer = io.BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=A4,
                             leftMargin=20*mm, rightMargin=20*mm,
                             topMargin=20*mm, bottomMargin=20*mm)

    styles = getSampleStyleSheet()
    story = []

    title_style = ParagraphStyle("Title", parent=styles["Title"],
                                  textColor=colors.HexColor("#667eea"), fontSize=22, spaceAfter=6)
    h2_style = ParagraphStyle("H2", parent=styles["Heading2"],
                               textColor=colors.HexColor("#764ba2"), fontSize=13, spaceAfter=4)
    body_style = styles["Normal"]

    story.append(Paragraph("EpiControl AI — Simulation Report", title_style))
    story.append(Paragraph(f"Generated: {datetime.datetime.now().strftime('%Y-%m-%d %H:%M')} | Virus: {virus_name} | Mode: {mode.title()}", body_style))
    story.append(HRFlowable(width="100%", thickness=1, color=colors.HexColor("#667eea")))
    story.append(Spacer(1, 8))

    # Virus parameters table
    story.append(Paragraph("Virus Parameters", h2_style))
    vdata = [
        ["Parameter", "Value"],
        ["R0 (Infectivity)", str(virus_config.get("R0", "N/A"))],
        ["Incubation Period", f"{virus_config.get('incubation_days', 'N/A')} days"],
        ["Infectious Period", f"{virus_config.get('infectious_days', 'N/A')} days"],
        ["Mortality Rate", f"{virus_config.get('mortality_rate', 0)*100:.2f}%"],
    ]
    vtable = Table(vdata, colWidths=[90*mm, 80*mm])
    vtable.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#667eea")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.HexColor("#f0f0ff"), colors.white]),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.grey),
        ("PADDING", (0, 0), (-1, -1), 5),
    ]))
    story.append(vtable)
    story.append(Spacer(1, 10))

    # Simulation results
    story.append(Paragraph("Simulation Results", h2_style))
    if metrics["overall"]["I"]:
        peak = max(metrics["overall"]["I"])
        final_r = metrics["overall"]["R"][-1]
        final_s = metrics["overall"]["S"][-1]
        total_ever = final_r + peak
        deaths = int(total_ever * virus_config.get("mortality_rate", 0.02))
        attack_rate = metrics.get("attack_rate", 0) * 100
        rdata = [
            ["Metric", "Value"],
            ["Peak Infected", f"{int(peak):,}"],
            ["Estimated Deaths", f"{deaths:,}"],
            ["Final Recovered", f"{int(final_r):,}"],
            ["Still Susceptible", f"{int(final_s):,}"],
            ["Attack Rate", f"{attack_rate:.1f}%"],
        ]
        rtable = Table(rdata, colWidths=[90*mm, 80*mm])
        rtable.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#764ba2")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.HexColor("#f5f0ff"), colors.white]),
            ("GRID", (0, 0), (-1, -1), 0.5, colors.grey),
            ("PADDING", (0, 0), (-1, -1), 5),
        ]))
        story.append(rtable)

    story.append(Spacer(1, 10))

    if hospital_summary:
        story.append(Paragraph("Healthcare System Impact", h2_style))
        hdata = [
            ["Metric", "Value"],
            ["Peak ICU Load", f"{hospital_summary.get('peak_icu_load_pct', 0):.1f}%"],
            ["ICU Capacity", f"{hospital_summary.get('icu_capacity', 0):,} beds"],
            ["Overflow Days", str(hospital_summary.get("overflow_days", 0))],
            ["Collapse Days", str(hospital_summary.get("collapse_days", 0))],
        ]
        htable = Table(hdata, colWidths=[90*mm, 80*mm])
        htable.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#ef4444")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.HexColor("#fff0f0"), colors.white]),
            ("GRID", (0, 0), (-1, -1), 0.5, colors.grey),
            ("PADDING", (0, 0), (-1, -1), 5),
        ]))
        story.append(htable)
        story.append(Spacer(1, 10))

    if best_policy:
        story.append(Paragraph("Recommendation", h2_style))
        story.append(Paragraph(f"<b>Optimal Strategy:</b> {best_policy}", body_style))
        story.append(Paragraph("Based on minimizing total deaths across all tested intervention strategies.", body_style))
        story.append(Spacer(1, 10))

    story.append(HRFlowable(width="100%", thickness=1, color=colors.grey))
    story.append(Spacer(1, 5))
    disclaimer = ParagraphStyle("Disclaimer", parent=styles["Normal"], fontSize=8, textColor=colors.grey)
    story.append(Paragraph(
        "This report is generated by EpiControl AI for educational and research purposes only. "
        "Not intended for clinical or policy use without expert review. "
        "Data sources: WHO, CDC, MOHFW India. | Team Neural Nexus | PRAKALP 2026",
        disclaimer
    ))

    doc.build(story)
    return buffer.getvalue()
