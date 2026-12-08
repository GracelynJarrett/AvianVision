# AvianVision Schedule Log

## About This Document

This document tracks the high-level project schedule for AvianVision, based on the tasks 
outlined in the approved project proposal. It serves as a quick reference to see what was 
planned, when it was planned, and whether the project is on track.

For day-to-day task tracking, see Trello. For detailed notes on what was done each day, 
see the Project Log. For any changes to the original plan, see the Change Log.

---

## Week 0 — Prep

- [x] Request IUCN API key
- [x] Set up Trello
- [x] Research Claude MCP
- [x] Review Next.js through tutorials
- [x] Watch MongoDB Atlas setup tutorials
- [ ] Set up Snowflake account *(Delayed — pushed to end of Week 3)*

---

## Week 1 — Project Setup + Phase 1

**Project Setup:**
- [x] Set up GitHub repository
- [x] Create file structure
- [x] Create documentation files
- [x] Create AI instruction file (CLAUDE.md)
- [ ] Create project MD file *(Delayed — the README file might work as the project MD file)*
- [X] Create all phase MD files

**Phase 1 — Dataset & Preprocessing:**
- [x] Access Hugging Face bird dataset
- [x] Verify dataset integrity
- [x] Set up image preprocessing pipeline
- [x] Set up MLflow for experiment tracking

---

## Week 2 — Phase 2 Start

- [x] Set up EfficientNetB0
- [x] Set up YAML config files
- [x] Begin training experiments
- [x] Log all experiments in MLflow

---

## Week 3 — Phase 2 Continued

- [x] Continue hyperparameter experiments
- [X] Validate models on validation dataset
- [X] Select best-performing model (80%+ accuracy)
- [X] Evaluate best model on test dataset
- [X] Set confidence threshold for unknown category
- [X] Register best model in MLflow
- [ ] Set up Snowflake account *(moved from Week 0)*

---

## Week 4 — Phase 2 Wrap-Up + Buffer

- [X] Continue working on Phase 2 if needed
- [X] Review and document model results
- [X] Verify best model is properly registered in MLflow
- [x] Start setting up Snowflake and loading datasets *(Snowflake account was set up but later removed — see Change Log)*
- [x] Start working on the enrichment pipeline

---

## Week 5 — Phase 3 (Data Enrichment Pipeline)

*Note: Snowflake was removed during this week. All data was loaded directly into MongoDB Atlas instead.*

- [x] Load enrichment data *(into MongoDB Atlas — Snowflake removed)*
  - [x] GBIF — bird range and migration data
  - [x] IUCN Red List API — endangered status, population trend, habitat
  - [x] Avian Diet Database — bird diet information
- [x] Set up pipeline to query on prediction *(queries MongoDB Atlas)*
- [x] Test enrichment pipeline
- [x] Flag missing data as "data not available"

---

## Week 6 — Phase 3 Wrap-Up + Phase 4 Start

**Phase 3:**
- [x] Finalize and document the enrichment pipeline

**Phase 4 — Backend:**
- [x] Set up FastAPI
- [x] Create initial API endpoints (/predict, /birds, /species, /stats, /health)
- [x] Connect MongoDB Atlas to FastAPI
- [x] Begin connecting EfficientNetB0 to FastAPI

---

## Week 7 — Phase 4 Complete

- [x] Finish and test all FastAPI endpoints
- [x] Verify predictions save correctly to MongoDB Atlas
- [x] Test full pipeline end-to-end
- [x] Document the backend
- [x] Create Phase 5 design

---

## Week 8 — Phase 5 (Frontend/Dashboard)

- [x] Build the Next.js dashboard
- [x] Create the prediction page
- [x] Display prediction results and confidence score
- [x] Display enrichment data
- [x] Build the model metrics page
- [x] Connect dashboard to FastAPI endpoints

---

## Week 9 — Frontend + Buffer + Stretch Goals + Presentation Prep

**Frontend:**
- [x] Build interactive range map (GBIF occurrence data)
- [x] Build bird diet page

**Buffer:**
- [x] Catch up if any phase runs over schedule
- [x] Final testing of the full system

**Stretch Goals:**
- [x] Begin implementing stretch requirements if on schedule *(bird gate model)*

**Presentation Prep:**
- [x] Check presentation requirements
- [x] Start building the presentation
- [ ] Plan outfit
- [x] Last-minute fixes and polish

---

## Week 10 — Presentation

- [ ] Present AvianVision
- [ ] Watch other student presentations
- [ ] Collect feedback on AvianVision