# rabbit

A command-line running pace calculator.
Named after the "rabbits": the pacers who set the tempo in a race.

```
$ rabbit -time 3:00:00 -dist marathon -every 5k -halfway -neg 2
Distance           42.2 km · 26.22 mi
Time               3:00:00
Pace               4:16 /km · 6:52 /mi
Negative split 2%  4:21 → 4:11 /km · 7:00 → 6:43 /mi

╭───────┬───────────────┬──────────┬──────────┬────────────┬────────────╮
│ Split │ Distance (km) │ Pace /km │ Pace /mi │ Split Time │ Total Time │
├───────┼───────────────┼──────────┼──────────┼────────────┼────────────┤
│     1 │             5 │     4:21 │     7:00 │      21:44 │      21:44 │
│     2 │            10 │     4:19 │     6:58 │      21:37 │      43:21 │
│     3 │            15 │     4:18 │     6:55 │      21:31 │    1:04:52 │
│     4 │            20 │     4:17 │     6:53 │      21:24 │    1:26:16 │
│  Half │          21.1 │     4:16 │     6:51 │            │    1:30:57 │
│     5 │            25 │     4:16 │     6:51 │      21:18 │    1:47:34 │
│     6 │            30 │     4:14 │     6:49 │      21:12 │    2:08:46 │
│     7 │            35 │     4:13 │     6:47 │      21:05 │    2:29:51 │
│     8 │            40 │     4:12 │     6:45 │      20:59 │    2:50:50 │
│     9 │          42.2 │     4:11 │     6:43 │       9:10 │    3:00:00 │
╰───────┴───────────────┴──────────┴──────────┴────────────┴────────────╯
```

In a terminal the table is coloured: splits faster than the target pace are
green, slower ones yellow, and the halfway row is highlighted. Colours are
turned off automatically when output is piped or `NO_COLOR` is set.

## Web app (iPhone and Android)

rabbit also runs in the browser at **https://code.dnorton.org/rabbit-pace/**,
with the same calculations as the CLI: splits, negative splits, fuel stops,
race equivalents, training zones and incline paces.

Distance, time and pace are always on screen, and changing one updates the
others: change the pace or the distance and the time follows; change the time
and the pace follows. Tap the lock under the distance ("Distance stays
fixed") to let the distance follow time and pace instead, e.g. to see how far
you'll get in 30 minutes. Time and pace have sliders, or tap a value and type
the digits: `4530` is 45:30. Below the form, pick splits, race
predictions or training paces; **mi + km** adds the other unit to the tables.
For splits, the options row sets the split length (or **Custom…** for any
length, such as 8 mi), and the **Pacing** and **Fuel** pills open a sheet:
pacing from a 1.5% positive to a 1.5% negative split with a chart of each
split against the average, and fuel stops by time or distance with how many
gels to carry and where each stop falls.
**Print pace band** prints the splits, in the unit and with the options
you've picked, as strips on a single page to cut out and tape around your
wrist, with fuel stops and halfway marked.

To install it on an iPhone:

1. Open the link in Safari (check the address starts with `https://`).
2. Tap the Share button: the square with an arrow pointing up.
3. Scroll down the share sheet and tap **Add to Home Screen**, then **Add**.

It then opens full-screen like an app and works offline, so it's there at the
start line even with no signal. On Android, open the link in Chrome and choose
**Install app** (or **Add to Home screen**) from the ⋮ menu.

## Install

### Homebrew (macOS and Linux)

```bash
brew install dnorton/tap/rabbit
```

Upgrade with `brew upgrade rabbit`. The binary isn't signed by Apple, so the
cask clears macOS's quarantine flag after installing; otherwise macOS would
report that rabbit "is damaged and can't be opened".

### Install script (Linux and macOS)

```bash
curl -fsSL https://raw.githubusercontent.com/dnorton/rabbit-pace/main/install.sh | sh
```

This downloads the latest release for your OS and CPU, checks it against the
release's `checksums.txt`, and installs `rabbit` to `~/.local/bin`. Run it
again to upgrade; delete `~/.local/bin/rabbit` to uninstall.

Prefer to read the script before running it?

```bash
curl -fsSLO https://raw.githubusercontent.com/dnorton/rabbit-pace/main/install.sh
less install.sh
sh install.sh
```

Options are set with environment variables:

```bash
# Install a specific version
curl -fsSL .../install.sh | RABBIT_VERSION=v0.1.0 sh

# Install system-wide
curl -fsSL .../install.sh | sudo RABBIT_INSTALL_DIR=/usr/local/bin sh
```

### Packages and other options

Packages and binaries for each release (including Windows `.zip` files) are
on the [releases page](https://github.com/dnorton/rabbit-pace/releases).

```bash
# Debian / Ubuntu
sudo apt install ./rabbit-pace_<version>_linux_amd64.deb

# Fedora / RHEL
sudo dnf install ./rabbit-pace_<version>_linux_amd64.rpm

# Alpine
sudo apk add --allow-untrusted ./rabbit-pace_<version>_linux_amd64.apk

# Arch
sudo pacman -U ./rabbit-pace_<version>_linux_amd64.pkg.tar.zst

# Anywhere with Go installed
go install github.com/dnorton/rabbit-pace/cmd/rabbit@latest

# Docker
docker run --rm ghcr.io/dnorton/rabbit-pace -pace 4:30 -dist 10k
```

The Linux package is called `rabbit-pace` (the command is still `rabbit`)
because Debian and Ubuntu already have an unrelated `rabbit` package.

## Usage

Give any two of `-time`, `-pace` and `-dist`. rabbit works out the third
(highlighted in the terminal) and prints a split table. `-unit km|mi` sets
the unit of `-pace` and of the splits (km by default).

```bash
# Finish time and splits for a pace and distance
rabbit -pace 4:30 -dist half
rabbit -pace 8:00 -unit mi -dist 26.2

# Pace and splits for a goal time
rabbit -time 3:00:00 -dist marathon

# How far you'll get, and splits, for a time and pace
rabbit -pace 5:00 -time 30:00

# Custom split length with -every (defaults to one -unit)
rabbit -pace 4:30 -dist marathon -every 5k

# Negative split: start 5% slower, finish 5% faster, same finish time
rabbit -pace 4:30 -dist half -neg 5

# Positive split: start 3% faster, finish 3% slower
rabbit -pace 8:00 -unit mi -dist 10k -pos 3

# Add a halfway row
rabbit -time 3:00:00 -dist marathon -every 5k -halfway -neg 2

# Add treadmill speed in mph, km/h, or both
rabbit -pace 7:00 -unit mi -dist 5k -mph
rabbit -pace 4:30 -dist 10k -kph
rabbit -pace 4:30 -dist 10k -mph -kph

# A row for each gel, every 30 minutes
rabbit -time 3:30:00 -dist marathon -every 5k -fuel 30min

# VDOT fitness score and predicted times at other distances
rabbit -time 45:30 -dist 10k -vdot -only
rabbit -time 45:30 -dist 10k -equiv

# Training paces (easy, marathon, threshold, interval, repetition)
rabbit -time 45:30 -dist 10k -zones

# The pace up a hill or treadmill incline that takes the effort of a flat pace
rabbit -pace 5:15 -unit mi -incline 6 -mph

# ...and a table of them, for a workout that climbs
rabbit -pace 5:15 -unit mi -incline 2,4,6,8,10 -mph
```

The split table shows pace in both min/km and min/mi. Run `rabbit -h` for
every flag.

### Hills and treadmills: `-incline`

`-incline` treats `-pace` as your pace on flat ground and gives the pace up
a slope that takes the same effort: what to set a treadmill to once it's on
an incline. It needs only a pace, and `-mph` or `-kph` then give the uphill
speed. With a time or distance as well, it's added to the usual summary.

```
$ rabbit -pace 5:15 -unit mi -incline 6 -mph
Flat pace     3:16 /km · 5:15 /mi
Incline       6%
Uphill pace   4:09 /km · 6:40 /mi
Uphill speed  9.0 mph
```

Give a list of inclines for a table, e.g. for a treadmill workout that
climbs (with just `-pace`; `-md` gives it as Markdown):

```
$ rabbit -pace 5:15 -unit mi -incline 2,4,6,8,10 -mph
Flat pace  3:16 /km · 5:15 /mi

╭─────────┬──────────┬──────────┬──────╮
│ Incline │ Pace /mi │ Pace /km │  MPH │
├─────────┼──────────┼──────────┼──────┤
│      2% │     5:43 │     3:33 │ 10.5 │
│      4% │     6:12 │     3:51 │  9.7 │
│      6% │     6:40 │     4:09 │  9.0 │
│      8% │     7:08 │     4:26 │  8.4 │
│     10% │     7:37 │     4:44 │  7.9 │
╰─────────┴──────────┴──────────┴──────╯
```

It uses the ACSM running equation, the usual one for treadmill training,
for inclines from 0 to 15%. In the web app it's under **Training**, as
*Hills and treadmills*: a slider for one incline, and a table from 2 to 10%.

### Just the numbers: `-only`

`-only` prints the summary without the split table:

```
# Pace from time + distance
$ rabbit -time 45:30 -dist 10k -only
Distance  10 km · 6.21 mi
Time      45:30
Pace      4:33 /km · 7:19 /mi

# Finish time from pace + distance
$ rabbit -pace 7:00 -unit mi -dist half -only -mph
Distance  21.1 km · 13.11 mi
Time      1:31:46
Pace      4:21 /km · 7:00 /mi
Speed     8.6 mph

# Distance from pace + time
$ rabbit -pace 5:00 -time 30:00 -only
Distance  6 km · 3.73 mi
Time      30:00
Pace      5:00 /km · 8:03 /mi
```

### Fuel stops: `-fuel`

`-fuel` adds a row for each gel or drink, so you know where on the course
(and at what clock time) each one falls. Give a time (`30min`, `45:00`, `1h`)
or a distance (`8k`, `5mi`, `800m`). As everywhere else in rabbit, `m` means
meters, so minutes are written `min`.

```
$ rabbit -time 3:30:00 -dist marathon -every 5k -fuel 30min -halfway
Distance  42.2 km · 26.22 mi
Time      3:30:00
Pace      4:59 /km · 8:01 /mi

╭────────┬───────────────┬──────────┬──────────┬────────────┬────────────╮
│  Split │ Distance (km) │ Pace /km │ Pace /mi │ Split Time │ Total Time │
├────────┼───────────────┼──────────┼──────────┼────────────┼────────────┤
│      1 │             5 │     4:59 │     8:01 │      24:53 │      24:53 │
│ Fuel 1 │          6.03 │     4:59 │     8:01 │            │      30:00 │
│      2 │            10 │     4:59 │     8:01 │      24:53 │      49:46 │
│ Fuel 2 │         12.06 │     4:59 │     8:01 │            │    1:00:00 │
│      3 │            15 │     4:59 │     8:01 │      24:53 │    1:14:39 │
│ Fuel 3 │         18.08 │     4:59 │     8:01 │            │    1:30:00 │
│      4 │            20 │     4:59 │     8:01 │      24:53 │    1:39:32 │
│   Half │          21.1 │     4:59 │     8:01 │            │    1:45:00 │
│ Fuel 4 │         24.11 │     4:59 │     8:01 │            │    2:00:00 │
│      5 │            25 │     4:59 │     8:01 │      24:53 │    2:04:25 │
│      6 │            30 │     4:59 │     8:01 │      24:53 │    2:29:18 │
│ Fuel 5 │         30.14 │     4:59 │     8:01 │            │    2:30:00 │
│      7 │            35 │     4:59 │     8:01 │      24:53 │    2:54:11 │
│ Fuel 6 │         36.17 │     4:59 │     8:01 │            │    3:00:00 │
│      8 │            40 │     4:59 │     8:01 │      24:53 │    3:19:05 │
│      9 │          42.2 │     4:59 │     8:01 │      10:55 │    3:30:00 │
╰────────┴───────────────┴──────────┴──────────┴────────────┴────────────╯
```

A stop that lands exactly on a split labels that split instead, e.g.
`2 (fuel 2)` for `-fuel 5k -every 5k`.

### Race fitness: `-vdot`, `-equiv` and `-zones`

Give a recent race result and `-vdot` adds Jack Daniels' VDOT, a fitness
score worked out from the Daniels/Gilbert equations. `-equiv` uses it to
predict your times at other distances, in place of the split table:

```
$ rabbit -time 45:30 -dist 10k -equiv
Distance  10 km · 6.21 mi
Time      45:30
Pace      4:33 /km · 7:19 /mi
VDOT      44.7

╭──────────┬───────────────┬─────────┬──────────┬──────────╮
│     Race │ Distance (km) │    Time │ Pace /km │ Pace /mi │
├──────────┼───────────────┼─────────┼──────────┼──────────┤
│    1500m │           1.5 │    5:58 │     3:59 │     6:24 │
│     Mile │          1.61 │    6:27 │     4:00 │     6:27 │
│       3K │             3 │   12:45 │     4:15 │     6:50 │
│       5K │             5 │   21:56 │     4:23 │     7:04 │
│      10K │            10 │   45:30 │     4:33 │     7:19 │
│      15K │            15 │ 1:10:02 │     4:40 │     7:31 │
│  10 Mile │         16.09 │ 1:15:30 │     4:42 │     7:33 │
│     Half │          21.1 │ 1:40:51 │     4:47 │     7:42 │
│ Marathon │          42.2 │ 3:29:30 │     4:58 │     7:59 │
╰──────────┴───────────────┴─────────┴──────────┴──────────╯
```

The race you ran is highlighted, and added as its own row if it isn't one of
the standard distances. Both need a race between 1500 m and the marathon.
Predictions assume equal training for each distance: a 10K runner who
hasn't done the long runs won't hit the marathon time.

`-zones` turns the same VDOT into Daniels' training paces:

```
$ rabbit -time 45:30 -dist 10k -zones
Distance  10 km · 6.21 mi
Time      45:30
Pace      4:33 /km · 7:19 /mi
VDOT      44.7

╭────────────┬───────────┬────────────┬──────────────────────────────────╮
│       Zone │  Pace /km │   Pace /mi │ Use                              │
├────────────┼───────────┼────────────┼──────────────────────────────────┤
│       Easy │ 5:21–6:25 │ 8:37–10:19 │ easy and long runs, recovery     │
│   Marathon │      4:58 │       7:59 │ marathon-pace runs               │
│  Threshold │      4:39 │       7:30 │ tempo runs, cruise intervals     │
│   Interval │      4:16 │       6:52 │ 3-5 minute repeats               │
│ Repetition │      4:01 │       6:28 │ 200-400 m repeats, full recovery │
╰────────────┴───────────┴────────────┴──────────────────────────────────╯
```

Threshold and interval are set as shares of VDOT that match Daniels'
published pace tables, easy is the 59–74% band he describes, marathon is
the predicted marathon pace, and repetition is interval pace less 6 seconds
per 400 m. Add `-mph` or `-kph` for treadmill speeds.

Use a recent race you ran all-out, not a goal time: a goal gives you the
paces for fitness you don't have yet.

VDOT is a trademark of The Run SMART Project, LLC. rabbit is not affiliated
with or endorsed by them; it implements the published Daniels/Gilbert
equations (*Oxygen Power*, 1979).

### Markdown (Obsidian, READMEs)

Add `-md` to print Markdown instead: the summary as a list (with the
calculated value in bold) and the splits as a table that renders properly
when pasted into Obsidian or any Markdown editor.

```bash
# Straight to the clipboard
rabbit -pace 7:00 -unit mi -dist 5k -halfway -md | wl-copy          # Wayland
rabbit -pace 7:00 -unit mi -dist 5k -halfway -md | xclip -sel clip  # X11
rabbit -pace 7:00 -unit mi -dist 5k -halfway -md | pbcopy           # macOS
```

That prints:

```markdown
- **Distance:** 5 km · 3.11 mi
- **Time:** **21:45**
- **Pace:** 4:21 /km · 7:00 /mi

| Split | Distance (mi) | Pace /km | Pace /mi | Split Time | Total Time |
|---:|---:|---:|---:|---:|---:|
| 1 | 1 | 4:21 | 7:00 | 7:00 | 7:00 |
| **Half** | 1.55 | 4:21 | 7:00 |  | 10:52 |
| 2 | 2 | 4:21 | 7:00 | 7:00 | 14:00 |
| 3 | 3 | 4:21 | 7:00 | 7:00 | 21:00 |
| 4 | 3.11 | 4:21 | 7:00 | 0:45 | 21:45 |
```

which renders as:

- **Distance:** 5 km · 3.11 mi
- **Time:** **21:45**
- **Pace:** 4:21 /km · 7:00 /mi

| Split | Distance (mi) | Pace /km | Pace /mi | Split Time | Total Time |
|---:|---:|---:|---:|---:|---:|
| 1 | 1 | 4:21 | 7:00 | 7:00 | 7:00 |
| **Half** | 1.55 | 4:21 | 7:00 |  | 10:52 |
| 2 | 2 | 4:21 | 7:00 | 7:00 | 14:00 |
| 3 | 3 | 4:21 | 7:00 | 7:00 | 21:00 |
| 4 | 3.11 | 4:21 | 7:00 | 0:45 | 21:45 |

### Input formats

Times and paces accept `hh:mm:ss`, `mm:ss`, or Go durations like `45m30s`.
Distances accept `10k`, `5km`, `13.1mi`, `800m`, `half`, `marathon`, or a bare
number in `-unit` (km by default). Quote distances that contain a space
(`-every "2 miles"`) or leave the space out (`2mi`).

## Development

```bash
go run ./cmd/rabbit -pace 4:30 -dist 10k          # run from source
go test ./...                                     # run the tests
go build ./cmd/rabbit                             # creates ./rabbit
docker build -t rabbit .                          # build the Docker image
```

### The web app

The web app in [`web/`](web/) is plain HTML, CSS and JavaScript with no
JavaScript build step. The calculations come from the CLI's own Go code,
compiled to WebAssembly: `buildReport` in `main.go` works out a report from
CLI-style flags, and [`main_wasm.go`](cmd/rabbit/main_wasm.go) exposes it to
JavaScript as `rabbit.calc(args)`, which returns the report as JSON.

```bash
scripts/build-web.sh                  # builds web/rabbit.wasm and copies wasm_exec.js
python3 -m http.server -d web         # then open http://localhost:8000
python3 scripts/make-icons.py         # redraw the app icons (needs Pillow)
```

Every push to `main` deploys it to GitHub Pages
([`.github/workflows/pages.yml`](.github/workflows/pages.yml)). The service
worker serves the cached app first and fetches updates in the background, so
a new version appears the second time the app is opened after a deploy.

## Releasing

Push a version tag and GitHub Actions does the rest:

```bash
git tag v0.1.0
git push origin v0.1.0
```

[`.github/workflows/release.yml`](.github/workflows/release.yml) runs
[GoReleaser](https://goreleaser.com) (config in
[`.goreleaser.yaml`](.goreleaser.yaml)) to build binaries and Linux packages
and attach them to a GitHub release, and pushes a multi-arch Docker image to
`ghcr.io/dnorton/rabbit-pace`.

To try a release locally without publishing anything:

```bash
goreleaser release --snapshot --clean   # output goes to ./dist
```

## License

[MIT](LICENSE)
