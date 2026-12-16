# One Way at a Time — toy specification

Working spec for the co-tenant ("AWS in space") argumentative toy. Read this before revising
`one-way-at-a-time.html`; it records the claim, the model, the presets and what each one argues.
The design rules are in `argumentative_toy_config.md`.

Status: first prototype, 16 December 2026. Tests: `node --test tests/` (33 cases, all passing).

---

## 1. Claim

On a shared satellite the scarcest resource is direction, and direction cannot be virtualised.
A co-tenant can starve you without breaking a single rule, simply by asking, legitimately and
inside its contract, to look somewhere else just before you need to look.

Closing line (fixed, below the verdict):
> A satellite can partition its power, its memory and its downlink. It can only look one way at a time.

## 2. The cloud analogy, and where it breaks

| Cloud (AWS) | Shared satellite | Why it differs |
|---|---|---|
| Noisy neighbour on a host: CPU steal, cache, disk I/O | Co-tenant on a bus: pointing, power, thermal, downlink | Compute can be time-sliced in microseconds. Attitude is time-sliced in tens of seconds. |
| Hypervisor isolates tenants | Payload hub isolates data and power | There is no hypervisor for the boresight; every tenant shares one attitude. |
| Context switch costs ~µs | Context switch is a slew: angle ÷ rate + settle | The switch cost depends on where the previous tenant left the spacecraft pointing. |
| A noisy neighbour is usually accidental | The attack needs no exploit, only well-placed requests | Every request is in-contract, so there is nothing to detect and no rule to cite. |

## 3. Model (the math that fits in the head)

- Window: target (x, y) is reachable while (x − v_g t)² + y² ≤ (h tan θmax)².
- Slew: t_slew = ∠(look_now, look_then) / ω + t_settle, solved by fixed-point iteration because the target moves while you turn.
- Scheduler: greedy, 30 s look-ahead. Each decision picks one feasible collect by policy:
  - `edf`: earliest window close (the neutral operator)
  - `turns`: alternate tenants when both have a feasible collect
  - `premium`: neighbour first whenever it has a feasible collect
- Honest neighbour: seeded random targets anywhere in reach.
- Adversarial neighbour: for each of your targets it runs the operator's published scheduler and picks, from a fixed grid (6 along-track offsets × 3 cross-track distances, far side), the placement that costs you the most. Every candidate is reachable and the total stays within quota.

### Constants

| Constant | Value | Source |
|---|---|---|
| μ | 398600.4418 km³/s² | [JPL SSD](https://ssd.jpl.nasa.gov/astro_par.html) |
| R_E | 6371 km | IUGG mean radius |
| h | 550 km | Common LEO rideshare altitude |
| v_g | ≈ 6.99 km/s | Derived from μ, R_E, h |
| θmax | 30° off-nadir | [WorldView-3, eoPortal](https://www.eoportal.org/satellite-missions/worldview-3) (single-pass collection at 30°) |
| ω | 0.5–6 °/s, default 1 °/s | Small-sat wheels 0.1–1 °/s ([Lappas, Surrey](http://www.ae.metu.edu.tr/~ozan/control/cmgaero.pdf)); agile requirement 3 °/s ([USU SSC12-X-1](https://digitalcommons.usu.edu/cgi/viewcontent.cgi?article=1080&context=smallsat)); CMG retarget in 4–5 s ([eoPortal](https://www.eoportal.org/satellite-missions/worldview-3)) |
| t_settle | 5 s | Agile-class figure; small sats are often worse |
| Dwell | 12 s per collect | Illustrative, not sourced |
| Neighbour quota | 40 % of pass in its own dwell | Illustrative SLA |
| Pass shown | 600 s, 40 s at 1× (15×) | Labelled under the canvas |

### Marked lies

Flat-Earth strip; rate-limited slews with no acceleration phase, momentum dumping or flexible
modes; one body-fixed boresight shared by both payloads; greedy scheduler. The slew model is
generous, so real losses would be worse.

## 4. Presets (default loads "Starvation by geometry")

| Preset | Settings | Outcome (you / neighbour) | Argues |
|---|---|---|---|
| Good neighbours | 1 °/s, 8 honest, edf | 7/8, 4/8, slewing 54 % | Even polite sharing loses a collect to a slew bill nobody booked. |
| Starvation by geometry | 1 °/s, 8 adversarial, edf | 0/8, 8/8, rules broken 0 | Eight in-contract requests can erase your pass. |
| Taking turns won't save you | 1 °/s, 8 adversarial, turns | 0/8, 8/8 | Fairness between tenants is no defence; the neighbour still sets your start point. |
| The premium tier | 1 °/s, 16 honest, premium | 4/8, 10/16 | Priority is the legal version of the attack. |
| Buy a faster wheel | 6 °/s, 8 adversarial, edf | 8/8, 8/8, slewing 35 % | Agility buys back the pass but not the boundary. |

Live verdicts after manual changes are chosen by outcome: rules broken; lost ≥ 4; lost 1–3;
nothing lost but slewing > 20 %; otherwise.

## 5. Context for the essay

- NASA's 2026 SmallSat state-of-the-art report says customers on multi-payload missions "should understand how power, data, pointing, and schedules are allocated and prioritized." ([NASA SST-SOA, Platforms](https://www.nasa.gov/smallsat-institute/sst-soa/platforms/))
- Loft Orbital's Cockpit paper describes rideshare payloads "generally competing for common resources" on systems that are "frequently oversubscribed." ([SpaceOps 2023](https://publications.spaceops.org/2023/download_by_id.php?id=0517))
- On Loft's YAM-3, SSCI's hosted autonomy payload had "attitude control authority over the spacecraft bus." A tenant that can steer the bus is the strong form of this toy's neighbour. ([USU SmallSat SSC21-I-05](https://digitalcommons.usu.edu/cgi/viewcontent.cgi?article=5004&context=smallsat))
- Sacra's Loft profile notes that each payload "uses up the satellite's limited power, capacity to shed heat, pointing time and downlink bandwidth." ([Sacra](https://sacra.com/c/loft-orbital/))

## 6. Open questions for revision

1. Should the operator's schedule be public? The adversary in the toy assumes it is. A sealed scheduler is the obvious defence, and it is also security through obscurity.
2. Momentum is a second shared resource: slews load the wheels, and a dump window is time nobody can point. That could become a second toy rather than a fifth knob.
3. Dwell is fixed at 12 s. A neighbour with longer collects could book fewer requests for the same damage.
4. Possible defences to show as presets: slew-cost billing (charge each tenant for the slew into its collect), cross-track keep-out bands per tenant, or per-tenant pointing reservations.
5. Strunk/White code scan (config §9) not yet done.
