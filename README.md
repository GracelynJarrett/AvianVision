# AvianVision

AvianVision is a capstone project where a machine learning model is trained to identify 
525 bird species from uploaded images. Once a species is identified, the system 
automatically pulls in additional information about that bird — such as its migration 
patterns, diet, and conservation status — to give the user a richer result.

> **Status:** In Progress — Neumont University Capstone Project (2026)

---

## What It Does

1. A user uploads an image
2. The bird gate model checks whether the image is actually a bird — if not, the user is shown a message to try a different photo
3. If the image passes the gate, the species classifier identifies the bird out of 525 possible species
4. If the model is not confident enough in its prediction, the result is flagged as unknown rather than returning an incorrect species
5. The identified species is looked up across GBIF, the IUCN Red List, and the Avian Diet Database to return enrichment information alongside the prediction

---

## Tech Stack

| Area | Technology |
|------|-----------|
| Machine Learning Model | EfficientNetB0 (transfer learning) |
| Experiment Tracking | MLflow |
| Backend | FastAPI + MongoDB Atlas |
| Frontend | Next.js |
| Dataset | Hugging Face — 525 bird species |
| Enrichment Sources | GBIF, IUCN Red List, Avian Diet Database |
| Visualizations | Tableau |
| Bird Gate Model | EfficientNetB0 (transfer learning) |

---

## Project Structure
AvianVision/
├── data/            # Dataset metadata and mapping files
├── docs/            # Project documentation and logs
├── models/          # Trained model weights and MLflow artifacts
├── notebooks/       # Exploratory analysis and experiments
├── configs/         # YAML configuration files
├── src/             # Source code
├── tests/           # Tests
├── api/             # FastAPI backend
├── dashbord/        # Next.js frontend
├── CLAUDE.md        # AI assistant instructions
└── requirements.txt

---

## How to Run

### Prerequisites
- Python 3.12
- Node.js (for the dashboard)
- A `.env` file in the project root with your API keys and MongoDB connection string

### 1. Install Python dependencies
```bash
pip install -r requirements.txt
```

### 2. Start the backend
```bash
uvicorn api.main:app --reload
```
The API will be available at `http://localhost:8000`.

### 3. Start the dashboard
```bash
cd dashbord
npm install
npm run dev
```
The dashboard will be available at `http://localhost:3000`.

### 4. Start MLflow (optional)
```bash
mlflow ui
```
The MLflow dashboard will be available at `http://localhost:5000`.

---

## Author

**Gracelyn Jarrett**
Applied AI and Data Engineering — Neumont University
gjarrett@student.neumont.edu