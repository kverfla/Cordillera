# ASL Signer

![The avatar signing a sentence](screenshots/preview.png)

Speak a sentence in English and a 3D avatar signs it in American Sign Language (ASL).
It's a static web app with no build step and no server: open `index.html` from any static
host over HTTPS (e.g. GitHub Pages: `https://<owner>.github.io/<repo>/asl-signer/`).
The microphone only works over HTTPS or on `localhost`.

## How it works

1. **Speech to text.** The browser's own speech recognition (Web Speech API) turns what you
   say into English text. It works in Chrome, Edge and Safari; Firefox doesn't support it, so
   there's always a text box too. In Chrome the audio is processed on Google's servers, in
   Safari on Apple's.
2. **English to ASL gloss** (`gloss.js`). A small rule set rearranges the sentence into a
   simplified ASL order: fixed phrases map to their signs (*thank you* → THANK-YOU,
   *I love you* → the I-L-Y handshape), articles, *to be* and auxiliary *do* are dropped,
   time words move to the front, and in wh-questions the question word moves to the end
   (*what is your name* → YOUR NAME WHAT). Words without a sign are fingerspelled; numbers use
   number signs.
3. **Signing** (`signs.js`, `pose.js`, `hands.js`, `avatar.js`). Each sign is written as
   handshape, location, palm and finger direction, and movement, in keyframes: for example
   THANK-YOU is a flat hand with the fingertips at the chin, moving forward and down. `pose.js`
   places each hand so the named spot (fingertips, thumb, palm…) lands on the named body
   location, then strings the signs into a timeline. `avatar.js` draws the signer with
   three.js. The signer is a rigged character built in Blender with MakeHuman's free MPFB add-on (`models/signer.glb`, CC0; how to rebuild it is in `models/README.md`). Her arms reach the hands with inverse kinematics, and every finger bone follows the solver's hand skeleton, whose proportions were measured from the model. The face carries
   the question grammar: eyebrows down for wh-questions, up for yes/no questions, plus a head
   nod or shake on YES, NO and NOT.

The dictionary has about 100 signs plus the fingerspelling alphabet and numbers 0–10. Tap
**Signs it knows** in the app to see them all. You can drag to turn the signer, slow it down,
and switch to a left-handed signer. `?text=Nice%20to%20meet%20you` in the URL signs that
sentence on load.

## Limits

ASL is a complete language with its own grammar, and much of its meaning is carried by facial
expression, body shifts and the use of space, which this avatar only hints at. The word-order
rules cover simple sentences. The signs are hand-animated approximations of dictionary forms
and haven't been reviewed by Deaf signers. Treat it as a learning toy, not a way to
communicate anything important; for that, use a qualified interpreter.

## Adding a sign

Add an entry to `SIGNS` in `signs.js` (the frame format is described at the top of
`pose.js`), and map the English words to it in `WORDS` in `gloss.js`. Handshapes live in
`hands.js`, body landmarks in `body.js`. When you change any app file, bump `VERSION` in
`sw.js` so installed copies pick up the new files.

`vendor/three-r187.min.js` is three.js r187 (MIT licence, `vendor/three-LICENSE.txt`), bundled
down to the classes this app uses plus `OrbitControls`, `RoomEnvironment` and `GLTFLoader`.
