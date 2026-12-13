# Project Qbusty (crystal PvP bots for 6b6t)

An army of Mineflayer crystal PvP bots, run from one page in your browser (http://localhost:4041). The bots guard an area you choose, fight anyone who isn't whitelisted inside it, and fly home to your restock station when they run low. They travel with a port of **VolytraFly**.

## Start
- **App (recommended):** run **Project-Qbusty-Setup.exe**. It installs in a few seconds (no admin needed), puts **Project Qbusty** on your desktop and in the Start menu, and opens it. If Windows shows "Windows protected your PC", click **More info** → **Run anyway** (the app isn't code-signed).
  - It opens in its own window. **Closing the window keeps the bots running** in the tray (the pink Q by the clock). Click the Q to open it again; right-click it for Start all / Stop all / **Quit**, which stops the bots.
  - Links like verify pages open in your normal browser, where the verify autofill script works.
  - Uninstall it from Windows Settings → Apps like any other program. Your bots and settings in `%APPDATA%\ProjectQbusty` are kept.
- **Single exe:** **Project-Qbusty.exe** runs the same thing in a black console window and opens the panel in your browser.
- **From source:** install Node.js (LTS) and double-click **start.bat**.

The panel uses port 4041, so it can run at the same time as the Sky Builder Panel (4040).

## Set up
1. **Army settings** (top card on the left):
   - **Guard area:** the centre X Y Z and a radius (the area is a square). Y is the ground level there.
   - **Home / restock station:** a spot in the middle of the base you build. Every chest, barrel and placed shulker box within **Restock radius** blocks of it is used. Fill them with the kit.
   - **Owners:** add your own in-game name. Owners can command the bots and are never attacked.
   - **Whitelist:** players the bots never attack. Every bot in the army is whitelisted automatically.
   - **Home command:** after a bot dies it respawns at spawn and sends this (for example `/home pvp`). Log in on each bot once and run `/sethome pvp` at the station.
   - **Loot chest** (optional): anything that isn't part of the kit goes in here when the bot restocks.
2. **+ Add bot** for each account: username, password (cracked accounts use `/login`), or pick **Premium (Microsoft)** and follow the code it shows. The **Post** is where it waits; leave it at 0 0 0 and the bots spread out around the area by themselves.
3. **Start** (or **Start all**). The bot logs in, walks the 6b6t portals, restocks, flies to its post and guards.

## Modes (buttons at the top, or commands)
- **Guard:** fight anyone not whitelisted inside the area.
- **Hold:** stay where they are, don't fight.
- **Home:** everyone goes back to the station.
- **Formation:** the bots make the picture from Picture mode.
- **Follow:** the bots bodyguard a player (asks you who).

## Picture mode (formations)
Click **Picture mode** on the left. Draw on the grid (left-click draws, right-click or **Erase** removes), pick a **shape** and how many dots it should have, or type **text** (A-Z, 0-9, `! ? - + . < >` and `<3` for a heart). Then press **Form up!**

- **Style:** *Ground* (standing on the ground), *Sky* (flat, hovering at Height above the middle) or *Wall* (an upright picture hovering in the air, along X or Z). Sky and wall need an elytra on every bot. They hover with VolytraFly and swap to a spare elytra before one breaks.
- **Blocks between dots**, **Rotate**, which way the bots **face**, and where the **middle** of the picture goes (0 0 0 = guard area centre).
- Each bot takes the dot nearest to it. With fewer bots than dots, the picture fills in from the top. Extra bots wait as spares.
- **Break formation to fight** (off by default): they leave the picture to fight enemies in the guard area, then go back.
- Dots with a bot on them get a green ring in the editor.

## In-game commands (owners only)
Whisper any bot, for example `/msg SkyGuard1 !wl add Steve`, or say it in public chat (the army only acts on it once). The bot whispers the answer back, split over several messages if it's long. Anyone who isn't an owner is ignored. `!help` lists everything (`!help 1` to `!help 4` for one page).

**Lists**
| Command | What it does |
| --- | --- |
| `!wl add/remove <name>`, `!wl list` | Whitelist: never attack these players |
| `!owner add/remove <name>`, `!owner list` | Who can give commands (can't remove the last owner) |

**Orders**
| Command | What it does |
| --- | --- |
| `!guard` | Fight anyone not whitelisted inside the guard area (normal mode) |
| `!hold` | Stay put, don't fight |
| `!home` | Everyone back to the restock station |
| `!follow` / `!follow <name>` / `!follow off` | Bodyguard you (or that player): stay close and fight anyone within Bodyguard range of them, anywhere. If they can't see you they send `/tpa` |
| `!target <name>` / `!target off` | Every bot goes after that player wherever they are, not just in the area (also `!attack`, `!kill`, `!focus`) |
| `!restock` | Everyone goes home and restocks now |
| `!form ...` | Picture mode (see above) |
| `!escape` / `!escape off` | Leave spawn mode (see below) |

**Moving**
| Command | What it does |
| --- | --- |
| `!come` | Every bot comes to you (walks or flies if they can see you, otherwise sends `/tpa` - accept them), then holds there |
| `!tpa [name]` | Every bot sends `/tpa` to you (or that player) |
| `!tpaccept [name]` | Every bot accepts your (or that player's) teleport request. Requests from owners are accepted automatically anyway |
| `!area here [radius]` / `!area <x> <z> [radius]` / `!area <radius>` | Move or resize the guard area (`here` = where you're standing) |
| `!sethome here` / `!sethome <x> <y> <z>` | Move the restock station |

**Info and control**
| Command | What it does |
| --- | --- |
| `!status` | Each bot's state and health |
| `!mode` | Current mode, who they're following, the current target |
| `!inv` | Totems (T), crystals (C), gapples (G) and armor % per bot |
| `!where` | Each bot's coordinates |
| `!stats` | Kills, deaths and totem pops |
| `!say <text>` | Every bot says it in chat |
| `!start <bot>` / `!stop <bot>` / `!start all` / `!stop all` | Turn bots on or off |

The prefix (`!`), whisper command (`/msg`), tpa command (`/tpa`) and tpa accept command (`/tpy`) can all be changed in Army settings. The panel's **Orders** card and the **Follow** button do the same as `!follow`, `!target` and `!restock`.

## The PvP kit
By default each bot carries the kit below. It restocks up to **Keep** and heads home when anything drops below **Low**. You can change the kit in Army settings.

| Item | Keep | Low |
| --- | --- | --- |
| Netherite helmet, chestplate, leggings, boots (worn) | 1 each | |
| Elytra | 2 | |
| Totem of Undying | 8 | 2 |
| End crystal | 192 | 24 |
| Obsidian | 64 | 8 |
| Enchanted golden apple | 24 | 3 |
| XP bottles | 128 | 16 |
| Netherite sword, netherite pickaxe | 1 each | |
| Respawn anchors, glowstone (AnchorAura) | 32, 64 | |
| Ender pearls | 16 | |

Use Mending armor so the XP bottles can repair it. The hotbar is sorted at every restock: sword, crystals, obsidian, gapples, XP, pickaxe, totem, anchors, glowstone.

## How they fight (Argus Client modules)
The combat is rebuilt for the bots after the PvP modules in [Argus Client](https://github.com/Boyonbike/Argus-Client) (nightly `dc6d155`), with the same behaviour and default settings. Argus's own code has no licence, so it's written fresh rather than copied. Every setting is in **Army settings**.

- **AutoCrystal:** separate Place rules (min damage 6, max self 12, damage ratio 1x) and Break rules (min 3, max self 8). AntiSuicide is on. A crystal that kills a target with no totem in hand ignores the limits. **FacePlace** below 4 hp or when their armor is at 10% or less. **Extrapolation** aims where the target will be in 4 ticks. **Instant** breaks its own crystals as they spawn, **Await** stops it stacking places, **TicksExisted 2** applies to other people's crystals, plus attack factor, **Weakness** sword swap, wall range, **BasePlace** obsidian, AssumeBestArmor, IgnoreNakeds.
- **Offhand (auto totem):** totem by default. Set **Item** to crystal or gapple and it holds that while healthy (crystals in the off-hand mean no hotbar switching). It goes back to a totem below 16 hp, while flying, and instantly when a crystal that would kill it spawns (**Lethal**). It logs totem pops.
- **FeetPlace:** obsidian round its feet, with **Center** and **Flatten**. **SelfTrap** (off by default) covers its head when someone's within 3 blocks.
- **AutoTrap:** traps the target's face and head (Legs and AntiStep optional).
- **HoleFill:** fills safe holes near the target so it can't hide.
- **AutoMine:** breaks the target's surround with the pickaxe, like a speedmine, and keeps fighting while the block breaks. **Safe** mode only mines where a crystal would then work.
- **AnchorAura:** respawn anchor plus glowstone explosions in the overworld and end, with its own damage limits.
- **AutoExp:** XP bottles until armor is at 100%. **AutoArmor:** best armor, Blast Protection on the leggings. **AntiBot:** ignores fake players. **Criticals** (packet, off by default). **AutoLog** (off by default): leaves when about to die and comes back.
- **No friendly fire:** nothing is used that would do more than **Max friend damage** to, or kill, another bot, an owner or a whitelisted player.
- **Chasing** stays inside the area. A target that runs out of the area is let go.

Fight order each tick: FeetPlace → SelfTrap → AutoCrystal → (when there's nothing to crystal) AutoTrap → HoleFill → AnchorAura → AutoMine → sword.

## VolytraFly (travel)
The flight is ported from [VolytraFly](https://github.com/Volizray/VolytraFly-Addon) by Volizray (public domain, CC0): its acceleration curve (start speed, step, plateau, max speed), no-crash (climbs over walls), no-unloaded-chunks (waits for chunks to load), anti-slam landing, the rubberband speed cap and max height. Like the builder bots it hovers without fireworks. A bot flies whenever its destination is more than **Fly above** blocks away and it has an elytra. Before a fight it lands and swaps the chestplate back on (chest-swap). It swaps in a spare elytra before one breaks.

**Max speed** starts at 8 blocks/tick to be safe. VolytraFly's own 6b6t default is 14.999. Raise it if 6b6t doesn't pull the bots back.

## Running 100+ bots
- **+ Add many** (top right): paste accounts (`name` or `name:password`, one per line) or make a numbered set like SkyBot001 to SkyBot100 with one password.
- Bots run in groups of **Bots per process** (10) in separate background processes. If one group crashes, only those bots drop, and the panel starts a new process and brings them back by itself. The top bar shows how many are online, how many processes and the memory used.
- Logins are spaced **Seconds between logins** (4s) apart, and reconnects get a random delay, so 100 bots don't all join at once after a server restart. 100 bots take about 7 minutes to all log in at 4s.
- Each bot asks for a **View distance** of 4 chunks, so it uses about 20 MB of memory (100 bots ≈ 2 GB). Path finding shares the CPU between the bots in a process, and the fight loop slows down a little when a process is busy, so bots don't get kicked for not answering the server.
- Only one bot answers public chat commands, so 100 bots don't all reply.

Tested on a local test server (Minecraft 1.21.4, 2 CPU cores shared with the server): 30 bots logged in within 15s, all stood in a heart, and a crashed process came back with its bots. At 60 bots the 2-core test machine itself ran out of CPU, so some logins were slow; on a normal PC talking to 6b6t's own server you'll have far more headroom.

## After dying
With **After dying: restock** on (default), a bot that dies respawns, sends the **Home command** if it's far from home (up to 5 tries, waiting out the cooldown), goes to the station, and restocks the **whole** kit and puts the armor on before going back to guarding, following or its formation. If the station is out of something it waits there and tries again, and goes out anyway once it has the essentials. If the server never respawns it, it reconnects after 30s, and it still remembers it has to restock.

## Verification (autofill)
When 6b6t wants an account verified, the panel shows a **Verify next (N)** button at the top and a box on the bot's page. Install the verify script once: open http://localhost:4041/sky-verify.user.js with Tampermonkey (or Violentmonkey) installed in your browser and click Install. **Reinstall it after updating Project Qbusty** (version 2.0) to get the new steps.

On every verify page the script:
1. Fills in the bot's username, ticks the "this is my account" box and picks the play reason (**Play reason** in Army settings → Verify pages, default *playing with friends*).
2. Waits for **you** to do the captcha and press Verify. It never touches the captcha.
3. When the page shows a new success message with no error, it tells the panel. The panel reconnects that bot straight away instead of after a minute.
4. Opens the next bot that needs verifying in the same tab (turn this off in Verify pages settings).

So for a batch of new accounts you click **Verify next** once, then just do captcha, Verify, captcha, Verify. **Copy name** is there too if you'd rather paste it.

## Leave spawn mode (new bots)
Press **Leave spawn** (or `!escape`). Each bot waits at spawn and picks up the gear you drop near it (armor, elytra, totems, crystals and the rest of the kit). It puts the armor on, then elytra-flies straight out of the ±5000 spawn area at **1.6 blocks/tick** (climbing counts towards that), 150 blocks past the edge, at Y 120. It lands and **/tpy's your teleport requests**: straight away when one shows in chat, plus every 20s as a backup. Once it's been teleported it waits for orders (`!guard`, `!follow`...). `!escape off` stops it. Speed, distance, height and /tpy timing are in Army settings.

## Restock stations and chests
Besides the main home you can add **extra restock stations** (Army settings, or stand there and `!addstation name [radius]`). A bot restocks at whichever station is nearest. You can also add **restock chests** by hand (stand next to one and `!addchest`, or `!addchest x y z`): they're used as well as the containers in the station's radius, or instead of them if **Only use the restock chests** is ticked. `!stations`, `!chests`, `!delstation name`, `!delchest x y z|all`.

## Server address and proxies
**Server the bots join** in Army settings sets the address, port and version for every bot (**Save and use for every bot**, optionally reconnecting the ones that are on), and new bots use it automatically. In game: `!server ip[:port] [version]`. Optional **proxies**, one per line: `host:port:user:pass` (the usual proxy-shop format), `user:pass@host:port` or `host:port`. Each is tried as SOCKS5 first, then HTTP; put `socks5://` or `http://` in front to force one.

**One IP per bot** (on by default): every bot joins from a different proxy, and two lines with the same host:port count as the same IP. A bot's own proxy (bot page → Server) is kept for it alone, and the rest of the list is handed out in bot order. A bot with no free proxy **does not log in**: it shows *no free proxy* rather than sharing an IP. The Proxies box shows how many proxies you have for how many bots. Turn the setting off to share the list round-robin. A bot's proxy can also be `none` to connect directly.

## PvP brain on/off
The **PvP brain** button in the header (or `!brain on|off` in game) switches every bot's brain off or on. Off: bots stay logged in and stand still. They don't fight, move, restock or swap totems, but they still respawn and answer commands. Saving Army settings never changes it.

## 6b6t PvP mode
When 6b6t says *PvP blocks /home and /tpa… for 60 seconds*, the bot stops sending /home and /tpa until the timer is up (it shows *PvP mode, /home blocked (Ns)*), then tries again.

## Joining (same as the Sky Builder bot)
Each bot sends `/login` (cracked accounts), then walks forward into each portal, backing out and waiting when 6b6t reports a join cooldown. **The PvP brain stays off until the bot is in the main server**, meaning it has gone through every portal (a real teleport, not just a long walk) or is within 5000 blocks of home, the area or a station. Until then it shows *waiting for main server* and tries the portals again every 30 s. If 6b6t later sends it back to the lobby or queue, the brain switches off and the bot walks back in. With **Portal walks** set to 0 (another server), it counts as in the main server as soon as it spawns.

## Walking
Bots never dig obsidian, bedrock, chests or ender chests (they go round). They dig through **cobblestone** and other filler (the list is in Army settings → Walking) with the pickaxe when something's in the way. They avoid water where there's another route, always swim up when they're in it, and a bot that stops getting anywhere for 4 seconds jumps, steps aside and re-plans.

## What's been tested
On a local test server with real bots: logging in, AutoArmor, Offhand totem, whispered and public commands (answered once), non-owners ignored, follow, come, guard (attacking a non-whitelisted player), whitelist stopping a fight, target outside the area, dying → reconnecting → going back to restock, a crashed bot process restarting, and formations. Restocking was tested against simulated chests (that test server's chests don't hold items). Crystals, anchors and elytra flight can't be tested there (it doesn't support them), so those were checked with the maths/simulation tests only.

## Notes
- Everything is saved in `%APPDATA%\ProjectQbusty\army.json` (passwords included, so don't share it). Bots and settings from the old Sky PvP Army folder are copied over the first time.
- Server version defaults to 1.21.11 (same as the builder bots). Change it per bot under **Server**.
- If 6b6t sends a verify link, the panel shows it and opens it in your browser.

## Build the exe yourself (Windows)
Install Node.js 20+ from nodejs.org, then double-click **build.bat** in this folder (or run `node app/build.js`). After a few minutes you get `dist\Project Qbusty\Project Qbusty.exe`. No installer: open the exe directly. Keep the whole `Project Qbusty` folder together, because the exe needs the files next to it. Your settings stay in `%APPDATA%\ProjectQbusty` either way.
