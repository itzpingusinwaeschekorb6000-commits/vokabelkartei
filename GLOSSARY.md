# Vokabelkartei

A flashcard app for school vocabulary in Latin and English. Pupils fill a **Kasten** from photos of their vocabulary lists, learn with flip cards and get quizzed by voice through ChatGPT.

## Kasten

**Kasten**:
The whole card box of one person, with five **Fächer**.
_Avoid_: Kartei, deck, collection

**Fach**:
One of five compartments of the **Kasten**. A **Karte** in compartment n is due again after 2^(n-1) days.
_Avoid_: level, box, stage

**Karte**:
One vocabulary item with its word, forms, meaning and note, together with its **Stand**.
_Avoid_: Vokabel (for the stored item), card entry

**Stand**:
Where a **Karte** is in the **Kasten**: its **Fach**, the day it is **fällig**, and how often it was right and wrong.
_Avoid_: progress, state

**fällig**:
A **Karte** is due when its due day is today or earlier.
_Avoid_: overdue, scheduled

**Lektion**:
A named group of **Karten** in one language, usually one list from the school book.
_Avoid_: unit, chapter, list

**Zwillinge**:
**Karten** in the same **Lektion** with the same word and meaning, ignoring long-vowel marks and capitals. They count as one and share one **Stand**.
_Avoid_: duplicates (in conversation, "Doppelte" is fine)

## Lernen und Abfragen

**Lernrunde**:
One session of flipping **Karten** and rating each as known or not known. A **Karte** not known comes back later in the same round.
_Avoid_: session, quiz

**Übungsrunde**:
A **Lernrunde** that repeats the wrong **Karten** of the last round and doesn't change any **Stand**.

**Abfrage**:
A spoken quiz in ChatGPT. The app writes the instructions and reads back the **Ergebnis**.
_Avoid_: Gespräch (for the feature), test

**Ergebnis**:
The line ChatGPT writes at the end of an **Abfrage**, numbering each word as right or wrong.

## Hinzufügen und Teilen

**Entwurf**:
Vocabulary read from photos or files that the user is checking before saving it into a **Lektion**.
_Avoid_: draft, import

**Sicherung**:
A file with all **Lektionen** and **Karten**, including their **Stand**.
_Avoid_: backup, export

**Geteilte Lektion**:
A link that holds one **Lektion**'s words without any **Stand**.
