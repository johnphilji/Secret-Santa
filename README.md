# Cousins' Secret Santa

A Secret Santa game in a 3D snow globe. Every family is a house and every cousin is a snowman. Siblings never draw each other, and odd numbers work because the draw makes one big circle.

## What's here

- `online/` is the live game: Google sign-in, a Firestore database and Firebase Hosting. Cousins join on their own phones and each sees only their own match. See [online/SETUP.md](online/SETUP.md) to put it online.
- `index.html`, `draw.js` and `scene.js` in the top folder are the earlier version for one shared device, with no sign-in.

## How it works

- `draw.js` picks the circle at random and checks that siblings can be kept apart.
- `scene.js` draws the globe and the gift box with three.js.
- `online/public/app.js` runs the online game.
- `online/firestore.rules` decides who can read and change what. Each player can read only their own match until the host reveals the circle.

## Update the live site

From the `online` folder:

    npx firebase-tools deploy --only firestore:rules,hosting --project YOUR-PROJECT-ID
