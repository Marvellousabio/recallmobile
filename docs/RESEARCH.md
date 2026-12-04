# Recall: research on student problems and where study apps are heading (Dec 2026)

## 1. Problems students face

| Problem | Evidence | What Recall has today |
|---|---|---|
| Students forget what they learned and cram before exams | This is the core problem in SPEC.md. The forgetting curve and cramming are well documented. | FSRS scheduling, a recall session after each lecture |
| **Making cards is the hard part** | Reviews say Anki's scheduler is the best, but users give up because building cards takes so long | AI makes flashcards and questions from each lecture |
| Data is expensive and the internet is unreliable | Students at a Kwara university protested online lectures over data costs; telecom tariffs went up | Offline-first design, Wi-Fi-only sync |
| Too little money for textbooks and printing | Leadership and UNIBEN reporting | A free tier and shared groups |
| Paywalls and lost data cause anger | Quizlet: 26% of bad reviews are about features moved behind a paywall. Quizlet and Knowt users report lost card sets | Local SQLite plus sync |
| Too many features to learn | RemNote is called "steep"; Anki's empty first week puts people off | Built around the timetable, with a "Today" home screen |
| Tools are split up | Students use NotebookLM for sources, Anki for review and ChatGPT for explanations | All three in one app |

## 2. What other apps do, and what we can take from them

- **Anki / FSRS**: per-user parameter optimisation, load balancing and an "easy days" setting → *we use default FSRS parameters.*
- **NotebookLM**: answers grounded in your sources with citations, audio overviews (a podcast of your notes), mind maps. It has **no** spaced repetition, which is our opening.
- **Knowt / Quizlet**: free AI notes to cards, a Learn mode that adapts question types, practice tests, a "match" game.
- **RemNote**: cards written inside your notes, image occlusion for diagrams.
- **Newer AI apps (Repeatica, MasteryAI, LectureAI)**: live lecture transcription, input from YouTube and PDFs, voice-to-voice tutors.

## 3. Where recall apps are heading
1. **AI makes the cards; the scheduler stays proven** (FSRS).
2. **Active recall graded by AI**: "explain it back" by voice instead of flipping cards.
3. **Knowledge graphs**: weakness in one topic spreads to the topics that depend on it.
4. **Planning for the exam date**, with fewer reviews spread out as the exam gets closer.
5. **Voice and audio first**: review while commuting, audio summaries.
6. **On-device AI** (small models): offline grading and generation, which suits users who can't afford data.
7. **Social accountability**: study with classmates, group streaks, shared question banks.

## 4. Recommendations for Recall, in priority order

**P0: things we already promise, done well**
1. **Personal FSRS optimisation**: once a user has more than about 400 reviews, fit their own parameters (ts-fsrs supports this). Add a target-retention slider (0.85 to 0.95).
2. **Exam-aware scheduling**: when an exam is set, change due dates so every card is reviewed at least once in the last 3 days. Pause new cards close to the exam.
3. **Voice "explain it back"**: record an answer, transcribe it, have the AI grade it against the key points. Offline, queue the answer and let the student grade themselves.
4. **Citations from source**: every card and tutor answer links to the transcript timestamp or slide page (the thing NotebookLM is trusted for).

**P1: things that set us apart**
5. **Audio recap**: a 3–5 minute AI audio summary per lecture, in the user's language, downloaded once over Wi-Fi.
6. **Past-question heatmap**: map past questions to topics and weight FSRS priority by how often each topic is tested.
7. **Image occlusion** for diagrams in slides and photos of the board (anatomy, engineering).
8. **Load balancing and quiet days**: spread due cards around class days and fellowship or work commitments.

**P2: future**
9. A topic dependency graph and a "readiness" score per exam.
10. Group features: a shared question bank, group challenges, a "who's on streak" list.
11. On-device grading with a small model for complete offline use.
12. Import from Anki (.apkg), Quizlet and PDFs, so we can win users from other apps.

**Never**: put a student's existing cards or reviews behind a paywall, or lose their data. Charge for AI compute and groups only.

## Sources
- https://unstar.app/blog/quizlet-anki-brainscape-knowt-studysmarter-flashcard-study-apps-ranked-2026
- https://www.remnote.com/blog/anki-vs-quizlet-vs-remnote
- https://fast.io/resources/best-ai-study-tools-2026/
- https://www.savemyexams.com/learning-hub/useful-resources/best-ai-flashcard-generator/
- https://scholarly.so/blog/best-ai-for-studying-reddit-2026
- https://www.legit.ng/education/1649861-kwara-university-students-reject-virtual-classes-data-price-hike
- https://leadership.ng/?p=747945
- https://repository.uniben.edu/sites/default/files/2025-12/Idorenyin%20Bassey.pdf
- https://apps.apple.com/ml/app/repeatica-ai-study-notes/id6751328228
