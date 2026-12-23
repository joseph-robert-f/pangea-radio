<p align="center">
  <img src="docs/media/logo.png" width="128" alt="A pixel-art globe that wears yellow headphones">
</p>

<h1 align="center">Pangea Radio</h1>

<p align="center">
  <b>A radio that plays the weather.</b><br>
  Pick a city. Your browser turns its weather into music.
</p>

<p align="center">
  <a href="https://pangearadio.app"><b>Listen at pangearadio.app</b></a>
  &nbsp;·&nbsp; <a href="#case-study-can-a-model-listen">Case study</a>
  &nbsp;·&nbsp; <a href="#how-weather-becomes-music">How it works</a>
  &nbsp;·&nbsp; <a href="#run-it-locally">Run it locally</a>
</p>

<p align="center">
  <a href="https://pangearadio.app/?city=tokyo&style=lofi&preset=rain-night"><img src="docs/media/performance.gif" width="880" alt="The performance view plays Tokyo in night rain. Yellow city notes and cyan weather notes move across a green score."></a>
</p>

Pangea Radio is a radio for 26 cities, plus any other city that you search for. It reads the current weather in a city and writes music from it. Rain, wind, clouds, temperature and daylight all change what you hear.

The project contains no audio files. A synthesizer in your browser makes every note, and also the wind and the rain.

Pangea Radio is also a case study. For 48 hours, committees of AI agents listened to this music and critiqued it. The goal was to test how well OpenAI's GPT-6.3 Astra can listen to sound and use judgement about it. [Read the case study.](#case-study-can-a-model-listen)

## Try a station

These links use simulated weather, so each one always opens the same station. Press **Play** when the page opens.

| Station | Weather | Style | What you hear |
| --- | --- | --- | --- |
| [Tokyo](https://pangearadio.app/?city=tokyo&style=lofi&preset=rain-night) | Night rain | Lo-fi | Glass plucks and a breath flute |
| [Reykjavík](https://pangearadio.app/?city=reykjavik&style=ambient&preset=snow-night) | Night snow | Ambient | Bowed harmonics and bowed strings |
| [Nairobi](https://pangearadio.app/?city=nairobi&style=minimal&preset=storm-day) | Thunderstorm | Minimal | Thumb piano and soft reeds |
| [Cairo](https://pangearadio.app/?city=cairo&style=minimal&preset=downpour-day) | Downpour | Minimal | Double strings and a vibraphone |
| [Honolulu](https://pangearadio.app/?city=honolulu&style=ambient&preset=clear-night) | Still night | Ambient | Slide guitar and a muted electric piano |

<p align="center">
  <a href="https://pangearadio.app/?city=new%20york&style=lofi&preset=snow-day"><img src="docs/media/radio.png" width="760" alt="The radio player for New York in the Snowfall preset. The jazz piano plays the city melody and singing bells play the weather."></a>
</p>

To hear the weather as it is now, open [pangearadio.app](https://pangearadio.app) and pick a city on the map.

## How weather becomes music

Two players share the lead. The **city** plays its own melody on its own instrument. The **weather** answers on a second instrument. A change in the weather changes the band, but the city keeps its tune.

<p align="center">
  <img src="docs/media/four-skies.gif" width="760" alt="Tokyo in four types of weather: sun, fog, a night storm and night snow. The yellow city melody stays. The tempo, key and weather instrument change.">
  <br><sub>One city in four types of weather. The yellow melody stays the same. The tempo, the key and the cyan weather part change.</sub>
</p>

| Weather | Effect on the music |
| --- | --- |
| Conditions | Select the second instrument, the chords and the bass rhythm |
| Daylight | Changes the key and the tempo |
| Temperature | Cold softens the start of each note. Heat makes the notes brighter |
| Wind | Increases the tempo and moves the instruments farther apart |
| Clouds | Slow the beat and soften the high notes |
| Humidity | Lets the notes ring longer |
| Rain | Adds a patter. Heavy rain makes the weather instrument repeat notes |
| Snow | Slows the beat and makes the notes longer |

- **26 cities** have their own written melody and their own instrument. For other cities, the name and the location select a melody and an instrument.
- **28 arrangements** cover 14 types of weather, by day and by night.
- **3 styles** are available: Ambient, Lo-fi and Minimal.
- **24 bars** make one cycle, in six sections. The order of the middle sections can change, and the melody varies as it repeats.

The [About page](https://pangearadio.app/#about) explains the station that you have tuned. It shows each reading, its effect and a short clip of each instrument.

<p align="center">
  <img src="docs/media/about.png" width="760" alt="The About page for Paris in passing showers. It shows two clips, a list of weather readings with their effects, and the 24-bar cycle.">
</p>

## Case study: can a model listen?

A test can find a clipped sample. It cannot tell you that two melodies get in the way of each other, or that fog sounds the same as an overcast sky. Those problems need a listener.

This project gave that job to GPT-6.3 Astra, a model that [accepts audio as input](https://help.openai.com/en/articles/20001743). Orchestrated agents worked in committees for 48 hours. They listened to the generated music and critiqued it.

Generated music is a difficult subject for this work:

- **There is no final recording to review.** The cities, arrangements and styles make 2,184 combinations. Each one also varies while it plays.
- **A correction can move the problem.** A change that helps one city can hurt a different city.
- **"Correct" is not the same as "good".** The code can be free of errors while the music is dull.

### How to make a fair listening test

A listener can find a match for the wrong reason, such as volume or the noise of rain. The blind trials in [`scripts/listen.mjs`](scripts/listen.mjs) remove those clues.

Each trial plays clip A, clip B and then clip X. The listener must say which clip X matches.

- **X is a new performance.** It uses a different random seed, so the listener must recognize the music and not the recording.
- **The wind and rain noise is off.** The listener must identify the weather from the notes.
- **The loudness is matched.** The script stops if the clips in a trial differ by more than 0.5 LU.
- **The pairs were set before anyone listened.** There are 20 city trials and 20 weather trials. Some pairs are difficult, such as fog and overcast.

People can do a similar test in the **listening room**. It runs only in local builds. It can also play the original music engine for comparison.

<p align="center">
  <img src="docs/media/listening-room.png" width="760" alt="The listening room during a blind test. The display says Mystery X, Identify by ear. Two buttons say Guess A and Guess B.">
</p>

### Compare the two engines

The first engine is still in the repository, in [`src/legacy.js`](src/legacy.js). You can compare it with the current engine, in [`src/music.js`](src/music.js).

| | Original engine | Current engine |
| --- | --- | --- |
| Fog and overcast, with equal readings | Identical audio | Different arrangements |
| Showers and downpour, with equal readings | Identical audio | Different arrangements |
| City melodies | Generated from the name and the location | 26 written melodies, with the generator for other cities |
| City instruments | One sound for each style | One instrument for each of the 26 cities |
| Weather part | Chimes, mostly at random times | A written part that takes turns with the city |

The [tests](tests/library.test.mjs) make sure that fog and overcast, and showers and downpour, do not become identical again.

### Measurements are the floor

Two scripts check the signal, so that the listeners can think about the music.

| Check | Coverage | Result |
| --- | --- | --- |
| [`scripts/matrix.mjs`](scripts/matrix.mjs) | All 2,184 combinations, 5 seconds each | 2,184 different renders. No clipped samples and no failures |
| [`scripts/endurance.mjs`](scripts/endurance.mjs) | 20 minutes without a stop, then 479 station changes in 60 seconds. Runs at 48 kHz and 44.1 kHz | No clipping, no dropouts and no clicks above the limit |

A different file is not always a difference that you can hear. That gap is the reason for the listening tests.

### Limits

This repository contains the method and the music. It does not contain the recordings, the answer keys or the critiques from the 48 hours. Read it as a case study and not as a benchmark.

## Run it locally

Use Node.js 22.

```sh
npm ci
npm run dev
```

Open the address that Vite shows. To open the listening room, add `?room` to the address.

To make your own blind trials, run this command. It writes WAV files and answer keys to `auditions/`, which Git ignores.

```sh
node scripts/listen.mjs auditions blind
```

### Test and preview

The packaging test reads files from the listening build. On a new checkout, run these commands in this order.

```sh
npm run build
npm test
npm run build:cloudflare
npm run preview -- --outDir dist/cloudflare --port 5187
```

Then open [the local preview](http://127.0.0.1:5187).

To repeat the signal checks, run `node scripts/matrix.mjs` and `node scripts/endurance.mjs`. Each one takes a few minutes.

### Find your way around

| Path | Contents |
| --- | --- |
| [`src/music.js`](src/music.js) | The synthesizer, the city melodies and the arranger. It runs in an AudioWorklet |
| [`src/banks/`](src/banks) | The 14 weather modules, each with a day and a night arrangement |
| [`src/weather.js`](src/weather.js) | Weather and city search requests |
| [`src/explain.js`](src/explain.js) | The text that explains each weather effect |
| [`src/ListeningRoom.jsx`](src/ListeningRoom.jsx) | The listening room |
| [`scripts/`](scripts) | Blind trials, signal checks and release checks |

<details>
<summary><b>Deployment</b></summary>

<br>

Push to `staging` and check [staging.pangearadio.app](https://staging.pangearadio.app). When it is ready, merge `staging` into `main` to update [pangearadio.app](https://pangearadio.app). A direct push to `main` also goes live.

Each Worker uses Cloudflare Workers Builds with the root directory of this repository and `npm run build:ci`. Preview builds are off. The deploy step runs only after the builds, tests and public file checks pass.

| Branch | Worker | Deploy command |
| --- | --- | --- |
| `staging` | `pangea-radio-staging` | `npm run deploy -- staging` |
| `main` | `pangea-radio` | `npm run deploy -- production` |

Only `dist/cloudflare/` goes to the Workers. The Cloudflare build makes sure that the listening room is not in the public files. Keep recordings, answer keys and reports out of Git.

Cloudflare manages both domains. Staging adds `scripts/staging-headers` to discourage indexing and caching. Anyone with the staging address can open it, so keep private listening material out of both deployments.

</details>

## Privacy

Pangea Radio has no accounts. It does not use GPS or your microphone. If you do not pick a home city, [GeoJS](https://www.geojs.io/privacy/) estimates one from your IP address. [Open-Meteo](https://open-meteo.com/) receives your city searches and the coordinates of the cities on the radio. Cloudflare hosts the live site, and its [Web Analytics](https://developers.cloudflare.com/web-analytics/about/) script counts page views and measures load times without cookies. Your settings stay in your browser.

## Credits

[Open-Meteo](https://open-meteo.com/) supplies the weather and the city search, with place data from [GeoNames](https://www.geonames.org/). [Natural Earth](https://www.naturalearthdata.com/) supplies the map data. See [the full credits](THIRD-PARTY.md) for the libraries, fonts, icons and licenses.

## License

Pangea Radio is available under the [MIT License](LICENSE). The libraries, fonts, icons and map data keep [their own licenses](THIRD-PARTY.md).
