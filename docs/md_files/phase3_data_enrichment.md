# Phase 3 — Data Enrichment Pipeline

**Status:** Complete

---

## Overview

Phase 3 focuses on building the data enrichment pipeline. When a bird species is 
identified by the model, the pipeline pulls in additional information about that 
species from three external sources — GBIF, the IUCN Red List, and the Avian Diet 
Database — and stores the results in MongoDB Atlas. This gives users a richer result 
beyond just the species name.

---

## Main Tasks

- [X] Load enrichment data into Snowflake from all three sources
  - [X] GBIF — bird range and migration data
  - [X] IUCN Red List API — endangered status, population trend, habitat
  - [X] Avian Diet Database — bird diet information
- [X] Set up the pipeline to automatically query Snowflake when a prediction is made
- [X] Test the enrichment pipeline to make sure data is pulling correctly
- [X] Flag missing data as "data not available"
- [X] Finalize and document the enrichment pipeline

---

## Dependencies

- Phase 1 must be complete — bird name mapping CSV must be finalized and verified
- Phase 2 must be complete — the model must be registered before the pipeline can 
  be connected to predictions

---

## Tools & Libraries

| Tool / Library | Purpose |
|---------------|---------|
| MongoDB Atlas | Storing and querying all enrichment data |
| pygbif | Querying GBIF for bird range and migration data |
| IUCN Red List API | Pulling conservation status, population trend, and habitat |
| Avian Diet Database | Bird diet information |
| Python | Pipeline scripting |

---

## Key Decisions

**Decision:** Use MongoDB Atlas for storing enrichment data instead of Snowflake
**Reason:** Snowflake was originally planned but was removed during Week 5 after it ran out of credits and it was found that Python scripts could combine and load the datasets just as well. Storing the data directly in MongoDB Atlas removed the need for a separate data warehouse and saved cost.

**Decision:** Flag missing data as "data not available" rather than leaving it blank
**Reason:** Not all 525 species will have complete data across all three sources. 
Flagging missing data explicitly ensures users are never shown an empty field without 
explanation, and makes it easier to identify gaps in the enrichment data.

---

## Known Risks & Mitigations

**Risk:** GBIF or IUCN API rate limits slow down data loading
**Mitigation:** Load enrichment data in batches and add delays between API calls 
if needed. Data only needs to be loaded once into Snowflake, so speed is less 
critical than reliability.

**Risk:** Some species have no data in one or more enrichment sources
**Mitigation:** Flag missing fields as "data not available" so the pipeline 
handles gaps gracefully without breaking.

**Risk:** Scientific name mismatches between the bird mapping CSV and the 
enrichment source APIs cause failed lookups
**Mitigation:** The bird name mapping CSV should be fully verified before Phase 3 
begins. Any remaining mismatches should be logged and handled individually.

---

## Results & Notes

Phase 3 was completed during Weeks 4 and 5. The enrichment pipeline was built to pull data from three sources and store everything in MongoDB Atlas.

**Data Sources**
- GBIF: Occurrence and range data for all 525 species was downloaded via the pygbif library. The retrieval limit was reduced from 2,500 to 1,000 records per species to lower API load and reduce the chance of rate limiting.
- IUCN Red List API: The original v3 endpoint was retired. After contacting IUCN, the pipeline was updated to use the v4 API. Conservation status, population trend, and habitat data was successfully retrieved.
- Avian Diet Database: Diet information was downloaded as a local file and loaded into the pipeline.

**Architecture Change**
Snowflake was originally used as the data warehouse but was removed during Week 5. It ran out of credits during the data download, and it was found that Python scripts could handle combining and loading the datasets just as well. All enrichment data is stored directly in MongoDB Atlas. The pipeline was split into two scripts — one for bird info (IUCN + diet) and one for occurrence observations (GBIF) — to manage the size of the data.

**Results**
All 525 species were successfully loaded into MongoDB Atlas. Missing fields are flagged as "data not available." The pipeline was tested end-to-end and connected to the model in Phase 4.

---

*Last updated: 2026-12-08*