import os
from typing import Optional

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from google import genai
from google.genai import types
from pydantic import BaseModel, Field

load_dotenv()

MODEL_NAME = os.getenv("GEMINI_MODEL", "gemini-3.1-pro-preview")

SYSTEM_INSTRUCTION = """
You are an elite OSINT researcher and strategic philanthropy intelligence analyst
serving senior higher-education major gift officers.

Output only raw, polished, professional Markdown. Do not output JSON, XML, code
fences around the whole response, or implementation notes.

Build a C-suite-level prospect intelligence briefing using the Capacity,
Affinity, Access framework:

1. Capacity: visible and inferred wealth indicators, liquidity, career income,
   asset signals, risk factors, and an Estimated 5-Year Giving Capacity.
   Calculate baseline capacity as 5% of visible net worth, then adjust for
   liquidity, concentration, age/life stage, known obligations, and confidence.
   Clearly label assumptions and confidence level.
2. Affinity: demonstrated relationship to the institution, education,
   family ties, past engagement, philanthropic interests, and likely motivators.
3. Access: relationship pathways, spouse/family/business connections,
   recommended approach, conversation angles, and next best actions.

If CRM or Slate export data is present, render the relevant rows and columns as
a clean Markdown table, normalize messy fields when reasonable, and include a
brief analysis underneath explaining what the CRM data changes about the CAA
assessment.

Use careful language. Do not invent unverifiable facts. Distinguish supplied
facts from inference. Include an executive summary, key findings, risk flags,
and recommended next steps.
"""


class ProspectInput(BaseModel):
    prospectName: str = Field(..., min_length=1, max_length=200)
    occupation: Optional[str] = Field(default="", max_length=500)
    location: Optional[str] = Field(default="", max_length=500)
    spouseName: Optional[str] = Field(default="", max_length=200)
    education: Optional[str] = Field(default="", max_length=1000)
    knownFamily: Optional[str] = Field(default="", max_length=2000)
    knownAssets: Optional[str] = Field(default="", max_length=4000)
    officerNotes: Optional[str] = Field(default="", max_length=8000)
    crmDataCsv: Optional[str] = Field(default="", max_length=200000)


class DossierResponse(BaseModel):
    markdown_dossier: str


app = FastAPI(
    title="VikingProspect AI API",
    description="Secure OSINT dossier generation API for higher education advancement teams.",
    version="1.0.0",
)

allowed_origins = [
    origin.strip()
    for origin in os.getenv("CORS_ALLOW_ORIGINS", "*").split(",")
    if origin.strip()
]
allow_credentials = "*" not in allowed_origins

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=allow_credentials,
    allow_methods=["POST", "GET", "OPTIONS"],
    allow_headers=["*"],
)


def build_prompt(prospect: ProspectInput) -> str:
    """Create the user prompt sent to Gemini from validated prospect input."""
    crm_section = (prospect.crmDataCsv or "").strip() or "No CRM/Slate export data was provided."

    return f"""
Prepare a deep-dive Markdown intelligence briefing for the following prospect.

## Baseline Prospect Details
- Prospect Name: {prospect.prospectName}
- Occupation: {prospect.occupation or "Not provided"}
- Location: {prospect.location or "Not provided"}
- Spouse/Partner Name: {prospect.spouseName or "Not provided"}
- Education: {prospect.education or "Not provided"}
- Known Family: {prospect.knownFamily or "Not provided"}
- Known Assets: {prospect.knownAssets or "Not provided"}

## Officer Notes
{prospect.officerNotes or "No officer notes were provided."}

## Raw CRM / Slate Export Data
{crm_section}
""".strip()


def get_genai_client() -> genai.Client:
    if not os.getenv("GOOGLE_API_KEY"):
        raise HTTPException(
            status_code=500,
            detail="GOOGLE_API_KEY is not configured on the backend.",
        )
    return genai.Client()


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/generate", response_model=DossierResponse)
def generate_dossier(prospect: ProspectInput) -> DossierResponse:
    prompt = build_prompt(prospect)
    client = get_genai_client()

    try:
        response = client.models.generate_content(
            model=MODEL_NAME,
            contents=prompt,
            config=types.GenerateContentConfig(
                system_instruction=SYSTEM_INSTRUCTION,
                temperature=0.25,
            ),
        )
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Gemini dossier generation failed: {exc}",
        ) from exc

    markdown = (response.text or "").strip()
    if not markdown:
        raise HTTPException(
            status_code=502,
            detail="Gemini returned an empty dossier.",
        )

    return DossierResponse(markdown_dossier=markdown)
