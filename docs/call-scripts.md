# Call scripts (DRAFT, needs native-speaker and doctor review)

Scripts are templates in `packages/scripts/<language>.yaml`. Variables in `{curly}` come from the family's own entries and are spoken verbatim. The call never adds medical advice.

## Reminder call, one medicine at a time (D22, founder 11 Dec 2026; the lines in use)

Hindi only for now. The call speaks Devanagari from `packages/scripts/hi.yaml` (`reminder_steps`); this is the same text in Roman Hindi for review. `[pause]` is the longer pause before the question.

1. Opening (its answer is also the check that the parent can hear the call). {names} = the family's spoken names exactly as typed; more than 3: "X, Y aur 2 aur". The "baad mein" sentence is said only when the call-back fits the 8 calls a day and comes before the next dose of the same medicine.
   > Namaste {person_name} ji. Hum Tasalli app ki taraf se bol rahe hain. {meal} ki {count} dawaiyon ka time ho gaya hai: BP wali aur allergy wali. Kya aap abhi dawai lene ke liye taiyaar hain? Taiyaar hain, to "haan" boliye, ya 1 dabaiye. Abhi nahi le sakte, to "nahi" boliye, ya 2 dabaiye. Dawai laane mein time lagega, to "baad mein" boliye, ya 3 dabaiye, hum 15 minute baad phir phone karenge.
2. Replies to the opening:
   - "haan" / 1: "Theek hai. Ek-ek karke dawai batate hain." (one medicine: "Theek hai.") and the medicines.
   - "baad mein" / 3 (baad mein, thodi der mein, 15 minute): "Theek hai. BP wali aur allergy wali dawai lene ki taiyaari kar lijiye. Hum 15 minute baad phir phone karenge. Namaste." One call-back.
   - "nahi" / 2 / "abhi nahi" (or "baad mein" when it was not offered): "Theek hai, hum aapke ghar walon ko bata denge. Jab ho sake, dawai le lijiye. Namaste." All not taken, the family is told once. "Me": "Theek hai. Jab ho sake, dawai le lijiye. Namaste."
   - Silence or unclear: "Maaf kijiye, samajh nahi aaya." and the question once more; still nothing: "Jawab nahi mila. Namaste." and the normal retries (10 minutes, 2 retries).
3. Call-back, 15 minutes later (no "baad mein" again; not picked up: the normal retries):
   > Namaste {person_name} ji. Tasalli app ki taraf se phir phone hai. Kya BP wali aur allergy wali dawai paas hai? Haan, to "haan" boliye, ya 1 dabaiye. Abhi nahi le sakte, to "nahi" boliye, ya 2 dabaiye.
4. Each medicine (wording from D20), then the question; the call waits 30 seconds:
   > Pehli dawai: BP wali. Telma 40 mg, 1 goli. Yeh ek chhoti si safed rang ki gol goli hai. Iska patta laal rang ka hai. [pause] Ab yeh dawai le lijiye, hum ruke hain. Le lene ke baad "haan" boliye, ya 1 dabaiye. Dobara sunna ho, to "phir se" boliye, ya 0 dabaiye. Nahi le sakte, to "nahi" boliye, ya 2 dabaiye.
5. Replies: "haan" / 1: "Theek hai." (taken). "nahi" / 2: "Theek hai." (not taken). "phir se" / 0: the medicine again (heard 3 times at most). Silence: "Koi jaldi nahi, aaram se lijiye. Le lene ke baad "haan" boliye, ya 1 dabaiye." and 30 seconds more; still nothing: "Koi baat nahi." (not taken). Unclear: "Maaf kijiye, samajh nahi aaya." and the question once more, then not taken. After "haan" at the opening the call is final: no retry or call-back for the medicines.
6. Endings: all taken: "Bahut achha, aapne saari dawaiyan le li hain. Thank you, namaste." Any not taken: "Theek hai. Jo dawai nahi li, uske baare mein hum aapke ghar walon ko bata denge. Thank you, namaste." (one family alert listing them). "Me": "Theek hai. Jab ho sake, dawai le lijiye. Thank you, namaste."

Sizes are three: bahut chhoti si, chhoti si, badi si. "Le li" is never asked for; a clear "le li" still confirms.

The sections below are the earlier drafts, kept for the other languages.

## Consent call (Hindi example, shown in Hindi and English)

> Namaste {person_name} ji. {child_name} aapko dawai ki yaad dilane ke liye phone karwana chahte hain. Agar aap haan kehna chahte hain, to "haan" boliye ya 1 dabaiye. Agar aap ye phone nahi chahte, to 9 dabaiye, phir hum kabhi phone nahi karenge.
>
> (Namaste {person_name} ji. {child_name} wants to send you medicine reminder calls. To agree, say "haan" or press 1. If you don't want these calls, press 9 and we will never call again.)

## Reminder call, first of the day (full)

> Namaste {person_name} ji, {child_name} ki taraf se dawai ka samay. Abhi {count} {dose_unit} leni hain.
> {for each medicine}: {ordinal}, {spoken_name}: {amount_text}, {appearance_phrase}, {pack_phrase}{disambiguator}. {food_phrase}. {extra_instruction}
> Dawai le lein, phir boliye "le li", ya 1 dabaiye. Dobara sunne ke liye 0. Pandrah minute baad yaad dilane ke liye 2.

## Reminder call, later in the day (short)

> {person_name} ji, {spoken_name} ka samay. {amount_text}, {food_phrase}. Le li to "le li" boliye ya 1 dabaiye.

## Building blocks

| Field | Example (hi) |
| --- | --- |
| appearance_phrase | chhoti safed gol goli, beech mein line |
| pack_phrase | laal patte se / bhoore bottle wali, orange dhakkan |
| disambiguator (number) | , 1 number wali |
| disambiguator (printed name) | , jis patte par A-M-L-O-D-A-C likha hai |
| food_phrase | nashte ke baad / khane se pehle |
| Sunday line | Nayi patti kholi ho to us par {number} likh dijiye. |

## Replies

| Reply | Keys | Phrases (hi, starting list; grow from the manual calling week) |
| --- | --- | --- |
| Confirm | 1 | le li, le liya, haan, haan le li, kha li, ho gaya |
| Snooze (opening only) | 3 | baad mein, thodi der mein, 15 minute |
| Repeat | 0 | phir se, dobara, samajh nahi aaya |
| Doctor changed medicine | 3 | doctor ne badli |
| Stop | 9 | band karo, mat karo phone |
| Not taken (checked first) | none | nahi, nahi li, abhi nahi |

Unclear speech: ask once more, then "1 dabaiye". Never treat silence or unclear speech as confirmation.
