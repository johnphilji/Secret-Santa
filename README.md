<h1 align="center">Cousins' Secret Santa</h1>

<p align="center">A Secret Santa for big families, played inside a 3D snow globe.<br>Everyone joins on their own phone, and brothers and sisters never draw each other.</p>

<p align="center"><a href="https://secret-santa-aab95.web.app"><b>Open the live site</b></a></p>

<p align="center"><img src="docs/home.jpg" alt="A snow globe in a moonlit pine forest, with Santa's sleigh crossing the moon and a letter listing the cousins by house" width="100%"></p>

## How a game goes

1. **The host adds a house for each family** and sends the invite link to the cousins.
2. **Each cousin signs in with Google,** types their name and picks their house. A snowman appears for them in the globe.
3. **The host shakes the globe.** It shakes on every open phone at the same moment.
4. **Everyone unwraps a gift** to see who they are buying for. Nobody else can see it, not even the host.
5. **After the gifts are swapped,** the host can show the whole circle.

<p align="center"><img src="docs/reveal.gif" alt="The globe shakes, a gift drops into the snow, and unwrapping it reveals a name" width="680"></p>

## On a phone

<p align="center"><img src="docs/phones.png" alt="Four phone screens: joining, waiting, the wrapped gift, and the name revealed" width="100%"></p>

## What makes it work

- **Siblings are kept apart.** Everyone in the same house is ruled out for each other.
- **Odd numbers are fine.** The draw makes one big circle, where each person gives to the next, so nobody is left over.
- **It tells you when a draw is impossible.** If one family is more than half the group, it says how many more players you need.
- **Nothing is half done.** The list closes before the draw, and all the matches are saved together or not at all.
- **You can come back any time.** Open the same link again and your name is still there.

<p align="center"><img src="docs/circle.jpg" alt="After the swap, the host shows the full circle of who gave to whom" width="100%"></p>

## Who can see what

| | Your match | Everyone's matches | Your email |
|---|---|---|---|
| **You** | Yes | After the host reveals them | Yes |
| **Other players** | After the host reveals it | After the host reveals them | No |
| **The host** | After revealing it | After revealing them | No |
| **Anyone without the invite** | No | No | No |

These limits are enforced by the database itself, in [`online/firestore.rules`](online/firestore.rules). The one exception is the owner of the Firebase project, who could look in the Firebase console.

## Music and motion

The soundtrack is a calm arrangement of "Silent Night" and "What Child Is This" for soft piano, music box and strings. Both tunes are in the public domain, and every note and sound effect is made by [`tools/make_audio.py`](tools/make_audio.py).

Browsers only allow sound after the first tap, so the music starts then. The round button in the corner turns it off. Anyone who has asked their device for less motion gets a still version of the page.

Try tapping the globe.

## Run your own

You need a free Firebase project. [`online/SETUP.md`](online/SETUP.md) walks through it step by step.

To update a site that is already running, deploy only the pages from the `online` folder. Players and matches stay as they are:

```
npx firebase-tools deploy --only hosting --project YOUR-PROJECT-ID
```

## What's in the folders

| Where | What it does |
|---|---|
| `online/public/app.js` | The game: sign-in, houses, joining, the draw and the reveal |
| `online/public/draw.js` | Picks the circle and keeps siblings apart |
| `online/public/scene.js` | The snow globe, the train and the gift box, in three.js |
| `online/public/forest.js` | Paints the night forest, the moon and the garland |
| `online/public/motion.js`, `sound.js` | Page animation, the sleigh, music and sound effects |
| `online/firestore.rules` | Who can read and change what |
| `tools/make_audio.py` | Makes the music and sounds (needs numpy, scipy and ffmpeg) |
| `index.html`, `draw.js`, `scene.js` | An earlier version for one shared device, with no sign-in |

There is no build step. The site is plain HTML, CSS and JavaScript, with Firebase for sign-in, data and hosting.

<sub>The names in the pictures are made up.</sub>
