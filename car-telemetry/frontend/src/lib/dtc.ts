// Plain-English trouble-code (DTC) dictionary.
//
// Covers the generic, standardized codes (SAE J2012 / ISO 15031-6): the same
// meaning in every car. Families that repeat per cylinder / sensor / bank are
// generated from templates; the rest are written out. Manufacturer-specific
// codes (P1xxx, P3xxx and most B/C/U codes) differ between brands, so for those
// — and any generic code not listed — `explainCode` decodes the code's
// structure instead ("manufacturer-specific code, ignition system").
//
// Written for people who are not mechanics: what it means, and how urgent it is.
// It is a guide, not a diagnosis; a code says what the computer noticed, not
// always which part is broken.

export type Severity = "high" | "medium" | "low";

export interface CodeExplanation {
  code: string;
  title: string;
  meaning: string;
  severity: Severity | null; // null = unknown code, urgency not known
  known: boolean; // true = found in the dictionary
  system: string; // Powertrain / Chassis / Body / Network
  category: string; // e.g. "Ignition system or misfire", "Manufacturer-specific"
}

export const SEVERITY_TEXT: Record<Severity, { label: string; advice: string }> = {
  high: {
    label: "Urgent",
    advice: "Stop or get it checked right away — continuing to drive can cause damage or be unsafe.",
  },
  medium: {
    label: "Check soon",
    advice: "Safe to drive carefully for now, but get it looked at soon.",
  },
  low: {
    label: "Not urgent",
    advice: "Safe to drive. Mostly affects emissions or efficiency — fix when convenient.",
  },
};

type Entry = [title: string, meaning: string, severity: Severity];
const D: Record<string, Entry> = {};

const add = (code: string, title: string, meaning: string, severity: Severity) => {
  D[code] = [title, meaning, severity];
};
const hex = (n: number, width = 4) => n.toString(16).toUpperCase().padStart(width, "0");
const p = (n: number) => `P${hex(n)}`; // p(0x0301) -> "P0301"

// ---- Sensor circuit families: circuit / range / low / high / intermittent ----

type Kind = "circuit" | "range" | "low" | "high" | "intermittent";
const KIND_TITLE: Record<Kind, string> = {
  circuit: "circuit problem",
  range: "reading doesn't make sense",
  low: "signal too low",
  high: "signal too high",
  intermittent: "signal cutting in and out",
};
const kindMeaning = (kind: Kind, name: string): string =>
  ({
    circuit: `The computer isn't getting a usable signal from the ${name}. Usually a failed sensor, a broken wire, or a loose or corroded plug.`,
    range: `The ${name} is reporting values that don't add up compared with the other sensors. The sensor may be failing, or there may be a real problem with what it measures.`,
    low: `The ${name} signal is lower than it can ever really be — often a shorted wire, an unplugged connector, or a failed sensor.`,
    high: `The ${name} signal is higher than it can ever really be — often a broken wire, a bad ground, or a failed sensor.`,
    intermittent: `The ${name} signal keeps dropping out — usually a loose connector or a wire rubbed through somewhere.`,
  })[kind];

function sensorFamily(start: number, name: string, what: string, severity: Severity, kinds: Kind[]) {
  kinds.forEach((kind, i) => {
    const cap = name.charAt(0).toUpperCase() + name.slice(1);
    add(p(start + i), `${cap} — ${KIND_TITLE[kind]}`, `${kindMeaning(kind, name)} This sensor ${what}.`, severity);
  });
}
const FIVE: Kind[] = ["circuit", "range", "low", "high", "intermittent"];
const FOUR: Kind[] = ["circuit", "range", "low", "high"];

sensorFamily(0x0100, "mass air flow (MAF) sensor", "measures how much air goes into the engine so the right amount of fuel can be added. A bad one causes rough running, stalling and poor mileage", "medium", FIVE);
sensorFamily(0x0105, "manifold pressure (MAP) sensor", "measures the air pressure in the intake to work out how hard the engine is working", "medium", FIVE);
sensorFamily(0x0110, "intake air temperature sensor", "measures the temperature of the air going into the engine", "low", FIVE);
sensorFamily(0x0115, "engine coolant temperature sensor", "tells the computer how warm the engine is, and often drives the temperature gauge and cooling fans. Keep an eye on the real temperature until it's fixed", "medium", FIVE);
sensorFamily(0x0120, "throttle/pedal position sensor A", "reports how far the throttle (gas pedal) is open. Faults often put the car in a reduced-power 'limp' mode", "medium", FIVE);
sensorFamily(0x0180, "fuel temperature sensor A", "measures the fuel temperature so fuel delivery can be adjusted", "low", FIVE);
sensorFamily(0x0185, "fuel temperature sensor B", "measures the fuel temperature so fuel delivery can be adjusted", "low", FIVE);
sensorFamily(0x0190, "fuel rail pressure sensor", "measures the fuel pressure feeding the injectors. Faults can cause hard starting, stalling or low power", "medium", FIVE);
sensorFamily(0x0195, "engine oil temperature sensor", "measures the engine oil temperature", "low", FIVE);
sensorFamily(0x0220, "throttle/pedal position sensor B", "is the backup sensor for throttle (gas pedal) position. Faults often put the car in a reduced-power 'limp' mode", "medium", FIVE);
sensorFamily(0x0225, "throttle/pedal position sensor C", "is a backup sensor for throttle (gas pedal) position. Faults often trigger reduced-power mode", "medium", FIVE);
sensorFamily(0x0235, "turbo boost pressure sensor A", "measures how much boost the turbocharger is making", "medium", FOUR);
sensorFamily(0x0325, "knock sensor 1 (bank 1)", "listens for engine knock (pinging) so ignition timing can be backed off before damage happens. Use the recommended fuel grade until it's fixed", "medium", FIVE);
sensorFamily(0x0330, "knock sensor 2 (bank 2)", "listens for engine knock (pinging) so ignition timing can be backed off before damage happens", "medium", FIVE);
sensorFamily(0x0335, "crankshaft position sensor A", "tells the computer how fast the engine is spinning and where the pistons are. The engine can stall or refuse to start without it", "high", FIVE);
sensorFamily(0x0340, "camshaft position sensor A (bank 1)", "tells the computer where the camshaft is, for fuel and spark timing. Can cause hard starting or stalling", "medium", FIVE);
sensorFamily(0x0345, "camshaft position sensor A (bank 2)", "tells the computer where the camshaft is, for fuel and spark timing", "medium", FIVE);
sensorFamily(0x0365, "camshaft position sensor B (bank 1)", "tells the computer where the second (usually exhaust) camshaft is", "medium", FIVE);
sensorFamily(0x0390, "camshaft position sensor B (bank 2)", "tells the computer where the second (usually exhaust) camshaft is", "medium", FIVE);
sensorFamily(0x0460, "fuel level sensor", "measures how much fuel is in the tank. The fuel gauge may be wrong — don't trust it until fixed", "low", FIVE);
sensorFamily(0x0520, "engine oil pressure sensor", "reports engine oil pressure. Check the oil level now to be safe; a real loss of oil pressure destroys engines", "medium", FOUR);
sensorFamily(0x0530, "A/C refrigerant pressure sensor", "monitors the air-conditioning pressure. The A/C may stop working, but the car is fine to drive", "low", FOUR);
sensorFamily(0x0705, "transmission range sensor (gear selector)", "tells the computers which position the shifter is in (P, R, N, D). Can cause odd shifting or a no-start in Park", "medium", FIVE);
sensorFamily(0x0710, "transmission fluid temperature sensor", "measures the automatic transmission's fluid temperature. Shifting may feel harsh", "medium", FIVE);
sensorFamily(0x0450, "EVAP pressure sensor", "checks the fuel-vapor system for leaks", "low", FIVE);

// ---- Misfires, injectors, coils, glow plugs (per cylinder) ------------------

add("P0300", "Random/multiple cylinder misfire", "The engine is misfiring on more than one cylinder — fuel isn't burning properly. Common causes: worn spark plugs, failing ignition coils, a vacuum leak or low fuel pressure. If the check-engine light is FLASHING, ease off: unburnt fuel can overheat and destroy the catalytic converter.", "high");
for (let n = 1; n <= 12; n++) {
  add(p(0x0300 + n), `Cylinder ${n} misfire`, `Cylinder ${n} isn't firing properly, so the engine shakes or feels down on power. Most often a worn spark plug or a failing ignition coil on that cylinder, sometimes a clogged injector. If the check-engine light is FLASHING, ease off — it can ruin the catalytic converter.`, "high");
  add(p(0x0200 + n), `Cylinder ${n} injector circuit`, `The computer sees an electrical fault with the fuel injector for cylinder ${n} — a broken wire, bad plug or failed injector. That cylinder will likely misfire.`, "medium");
  const base = 0x0261 + 3 * (n - 1);
  add(p(base), `Cylinder ${n} injector circuit low`, `The electrical signal to cylinder ${n}'s fuel injector is too low — usually a shorted wire or failed injector.`, "medium");
  add(p(base + 1), `Cylinder ${n} injector circuit high`, `The electrical signal to cylinder ${n}'s fuel injector is too high — usually a broken wire or failed injector.`, "medium");
  add(p(base + 2), `Cylinder ${n} contribution/balance`, `Cylinder ${n} is making noticeably more or less power than the others. Often a clogged or leaking injector (mostly seen on diesels).`, "medium");
  const coil = String.fromCharCode(64 + n); // A..L
  add(p(0x0350 + n), `Ignition coil ${coil} circuit`, `Electrical fault with ignition coil ${coil} (normally the coil for cylinder ${n}). Expect a misfire on that cylinder; usually the coil itself or its plug.`, "medium");
}
for (let n = 1; n <= 8; n++) {
  add(p(0x0670 + n), `Cylinder ${n} glow plug circuit`, `Diesel only: the glow plug that pre-heats cylinder ${n} for cold starts has an electrical fault. Cold starts may be rough or slow; usually the glow plug itself.`, "low");
}
add("P0670", "Glow plug control module circuit", "Diesel only: the module that powers the glow plugs (cold-start heaters) has a fault. Cold starts may be hard.", "medium");

// ---- Oxygen sensors -----------------------------------------------------------

const O2_BLOCKS: [number, number, number][] = [
  [0x0130, 1, 1], [0x0136, 1, 2], [0x0142, 1, 3],
  [0x0150, 2, 1], [0x0156, 2, 2], [0x0162, 2, 3],
];
const O2_POS: Record<number, string> = {
  1: "the upstream sensor (before the catalytic converter), used to set the fuel mixture",
  2: "the downstream sensor (after the catalytic converter), used to check the converter works",
  3: "the third sensor, further down the exhaust",
};
const O2_KINDS: [string, string][] = [
  ["circuit problem", "The oxygen sensor's signal is faulty or missing — a failed sensor or damaged wiring."],
  ["reads lean (low voltage)", "The sensor reports too much oxygen all the time. Could be a worn sensor, an exhaust leak near it, or a real lean (too little fuel) condition."],
  ["reads rich (high voltage)", "The sensor reports too little oxygen all the time. Could be a failed sensor, a wiring short, or a real rich (too much fuel) condition."],
  ["slow response", "The sensor reacts too slowly. Almost always just an old, worn-out sensor."],
  ["no activity", "The sensor's signal isn't changing at all — a dead sensor or a broken wire."],
  ["heater circuit", "The sensor's built-in heater has failed, so it works poorly until the exhaust gets hot. Hurts mileage and emissions; usually fixed by replacing the sensor."],
];
for (const [start, bank, sensor] of O2_BLOCKS) {
  O2_KINDS.forEach(([title, meaning], i) => {
    add(
      p(start + i),
      `O₂ sensor bank ${bank} sensor ${sensor} — ${title}`,
      `${meaning} This is ${O2_POS[sensor]}. Bank ${bank} is ${bank === 1 ? "the side of the engine with cylinder 1" : "the side without cylinder 1 (V6/V8 engines)"}.`,
      sensor === 1 && i < 5 ? "medium" : "low",
    );
  });
}
const HEATER: [number, string][] = [[0x0030, "bank 1 sensor 1"], [0x0036, "bank 1 sensor 2"], [0x0050, "bank 2 sensor 1"], [0x0056, "bank 2 sensor 2"]];
for (const [start, where] of HEATER) {
  add(p(start), `O₂ sensor heater control circuit (${where})`, `The heater inside the oxygen sensor (${where}) has an electrical fault. Mileage and emissions suffer a little; usually the sensor needs replacing.`, "low");
  add(p(start + 1), `O₂ sensor heater circuit low (${where})`, `The oxygen sensor heater (${where}) circuit voltage is too low — usually a failed sensor heater or blown fuse.`, "low");
  add(p(start + 2), `O₂ sensor heater circuit high (${where})`, `The oxygen sensor heater (${where}) circuit voltage is too high — usually a failed sensor or wiring short.`, "low");
}
add("P2195", "O₂ sensor stuck lean (bank 1 sensor 1)", "The upstream oxygen sensor keeps reporting lean. Often a vacuum leak, exhaust leak, or a worn sensor.", "medium");
add("P2196", "O₂ sensor stuck rich (bank 1 sensor 1)", "The upstream oxygen sensor keeps reporting rich. Often a leaking injector, high fuel pressure, or a worn sensor.", "medium");
add("P2197", "O₂ sensor stuck lean (bank 2 sensor 1)", "The bank 2 upstream oxygen sensor keeps reporting lean. Often a vacuum or exhaust leak, or a worn sensor.", "medium");
add("P2198", "O₂ sensor stuck rich (bank 2 sensor 1)", "The bank 2 upstream oxygen sensor keeps reporting rich. Often a leaking injector or a worn sensor.", "medium");
add("P2270", "O₂ sensor stuck lean (bank 1 sensor 2)", "The sensor after the catalytic converter keeps reporting lean — often an exhaust leak or a worn sensor.", "low");
add("P2271", "O₂ sensor stuck rich (bank 1 sensor 2)", "The sensor after the catalytic converter keeps reporting rich — often a worn sensor or the engine running rich.", "low");
add("P2272", "O₂ sensor stuck lean (bank 2 sensor 2)", "The bank 2 sensor after the catalytic converter keeps reporting lean — often an exhaust leak or worn sensor.", "low");
add("P2273", "O₂ sensor stuck rich (bank 2 sensor 2)", "The bank 2 sensor after the catalytic converter keeps reporting rich — often a worn sensor.", "low");
add("P2A00", "O₂ sensor range/performance (bank 1 sensor 1)", "The upstream oxygen sensor's readings don't make sense. Usually a worn sensor or an exhaust leak.", "medium");
add("P2A03", "O₂ sensor range/performance (bank 2 sensor 1)", "The bank 2 upstream oxygen sensor's readings don't make sense. Usually a worn sensor or an exhaust leak.", "medium");
add("P2237", "O₂ sensor positive current circuit open (bank 1 sensor 1)", "Wiring fault in the wide-band upstream oxygen sensor — usually the sensor or its connector.", "medium");
add("P2251", "O₂ sensor negative current circuit open (bank 1 sensor 1)", "Wiring fault in the wide-band upstream oxygen sensor — usually the sensor or its connector.", "medium");

// ---- Fuel mixture and fuel system ----------------------------------------------

add("P0170", "Fuel trim problem (bank 1)", "The computer has had to correct the fuel mixture more than it's allowed to. Look for vacuum leaks, a dirty MAF sensor or fuel delivery problems.", "medium");
add("P0171", "Engine running too lean (bank 1)", "The engine is getting too much air or too little fuel. The most common cause is a vacuum leak (a cracked hose), then a dirty MAF sensor, a weak fuel pump or a clogged fuel filter.", "medium");
add("P0172", "Engine running too rich (bank 1)", "The engine is getting too much fuel or too little air. Causes include a leaking injector, high fuel pressure, a faulty MAF or coolant sensor, or a very dirty air filter.", "medium");
add("P0173", "Fuel trim problem (bank 2)", "The computer has had to correct the fuel mixture on bank 2 more than it's allowed to.", "medium");
add("P0174", "Engine running too lean (bank 2)", "Too much air or too little fuel on bank 2. If P0171 is also set, look for something shared: a vacuum leak, dirty MAF sensor or weak fuel pump.", "medium");
add("P0175", "Engine running too rich (bank 2)", "Too much fuel or too little air on bank 2. If P0172 is also set, look for a shared cause like high fuel pressure or a bad MAF sensor.", "medium");
add("P2096", "Post-catalyst fuel trim too lean (bank 1)", "The sensor after the catalytic converter says the mixture is lean. Often an exhaust leak or a worn oxygen sensor.", "low");
add("P2097", "Post-catalyst fuel trim too rich (bank 1)", "The sensor after the catalytic converter says the mixture is rich. Often a worn converter or oxygen sensor.", "low");
add("P2098", "Post-catalyst fuel trim too lean (bank 2)", "The bank 2 sensor after the catalytic converter says the mixture is lean. Often an exhaust leak.", "low");
add("P2099", "Post-catalyst fuel trim too rich (bank 2)", "The bank 2 sensor after the catalytic converter says the mixture is rich.", "low");
add("P2187", "Too lean at idle (bank 1)", "The engine runs lean only at idle — classic sign of a vacuum leak (cracked hose, bad intake gasket, PCV valve).", "medium");
add("P2188", "Too rich at idle (bank 1)", "The engine runs rich at idle — often a leaking injector or purge valve stuck open.", "medium");
add("P2189", "Too lean at idle (bank 2)", "Bank 2 runs lean at idle — usually a vacuum leak.", "medium");
add("P2190", "Too rich at idle (bank 2)", "Bank 2 runs rich at idle — often a leaking injector.", "medium");
add("P0087", "Fuel pressure too low", "The fuel system can't build enough pressure. Expect hesitation, low power or stalling. Usually a weak fuel pump, clogged filter or pressure regulator.", "medium");
add("P0088", "Fuel pressure too high", "Fuel pressure is above what it should be — usually a faulty pressure regulator or sensor.", "medium");
add("P0089", "Fuel pressure regulator performance", "The fuel pressure regulator isn't holding the pressure the computer asks for.", "medium");
add("P0093", "Large fuel leak detected", "The computer thinks fuel is leaking from the high-pressure fuel system. Check for the smell of fuel or wet spots — a fuel leak is a fire risk. Don't drive until checked.", "high");
add("P0230", "Fuel pump primary circuit", "Electrical fault in the fuel pump's power circuit (relay, fuse or wiring). The engine may not start or may stall.", "medium");
add("P0627", "Fuel pump control circuit open", "The wire that switches the fuel pump on is open. The engine may not start or may cut out.", "medium");
add("P0628", "Fuel pump control circuit low", "The fuel pump control circuit voltage is too low — a short or failed relay/module.", "medium");
add("P0629", "Fuel pump control circuit high", "The fuel pump control circuit voltage is too high — a wiring or module fault.", "medium");

// ---- Air, idle, throttle ---------------------------------------------------------

add("P0068", "Air flow doesn't match throttle position", "The amount of air measured doesn't match how far the throttle is open. Usually a vacuum leak, dirty throttle body, or a bad MAF/MAP sensor.", "medium");
add("P0069", "Manifold pressure vs. barometric pressure mismatch", "With the engine off, the intake pressure sensor and the outside-pressure reading should agree, but don't. Usually a faulty MAP sensor.", "low");
add("P0505", "Idle air control system", "The system that holds a steady idle isn't working. Idle may be too high, too low or stall. Often a dirty throttle body or idle valve.", "medium");
add("P0506", "Idle speed lower than expected", "The engine idles slower than it should. Often a dirty throttle body or idle air valve.", "low");
add("P0507", "Idle speed higher than expected", "The engine idles faster than it should. Usually a vacuum leak or dirty idle air valve.", "low");
add("P0638", "Throttle actuator range/performance (bank 1)", "The electronic throttle isn't moving the way it's told to. The car may go into reduced-power mode. Often a dirty or failing throttle body.", "medium");
add("P2101", "Throttle motor circuit range/performance", "The electric motor that opens the throttle isn't behaving correctly. Expect reduced-power 'limp' mode. Usually the throttle body or its wiring.", "medium");
add("P2111", "Throttle stuck open", "The electronic throttle isn't closing like it should. The car may limit power for safety. Get it checked soon.", "high");
add("P2112", "Throttle stuck closed", "The electronic throttle isn't opening like it should. The car will likely have very little power.", "high");
add("P2119", "Throttle body range/performance", "The throttle body isn't reaching the position the computer asks for — often carbon build-up or a failing throttle body. May cause reduced power.", "medium");
add("P2122", "Gas pedal sensor D — signal too low", "One of the gas pedal's position sensors reads too low. The car may limit power. Usually the pedal assembly or its plug.", "medium");
add("P2123", "Gas pedal sensor D — signal too high", "One of the gas pedal's position sensors reads too high. The car may limit power. Usually the pedal assembly or its plug.", "medium");
add("P2127", "Gas pedal sensor E — signal too low", "The second gas pedal position sensor reads too low. The car may limit power.", "medium");
add("P2128", "Gas pedal sensor E — signal too high", "The second gas pedal position sensor reads too high. The car may limit power.", "medium");
add("P2135", "Throttle sensors A/B disagree", "The two throttle position sensors should agree, but don't. The car will usually go into reduced-power mode. Usually the throttle body or its connector.", "medium");
add("P2138", "Gas pedal sensors D/E disagree", "The two gas pedal sensors should agree, but don't. The car will usually limit power. Usually the pedal assembly.", "medium");
add("P2004", "Intake runner control stuck open (bank 1)", "A flap inside the intake manifold that improves low-speed power is stuck open. Slight loss of low-end power.", "low");
add("P2008", "Intake runner control circuit open (bank 1)", "Electrical fault with the intake manifold flap actuator.", "low");
add("P2015", "Intake runner position sensor range/performance (bank 1)", "The intake manifold flap isn't where it should be — often a broken linkage or worn actuator.", "low");
add("P2279", "Intake air system leak", "Air is getting into the engine without being measured — a vacuum leak, cracked intake boot or loose clamp.", "medium");

// ---- Camshaft timing (variable valve timing) -------------------------------------

const camTiming = (code: string, cam: "A" | "B", bank: 1 | 2, issue: "circuit" | "advanced" | "retarded") => {
  const camName = cam === "A" ? "intake" : "exhaust";
  if (issue === "circuit") {
    add(code, `Camshaft timing actuator ${cam} circuit (bank ${bank})`, `Electrical fault with the variable valve timing solenoid for the ${camName} camshaft (bank ${bank}). Usually the solenoid or its plug. Can cause rough idle and low power.`, "medium");
  } else {
    add(code, `Camshaft timing over-${issue === "advanced" ? "advanced" : "retarded"} (bank ${bank}, ${camName})`, `The ${camName} camshaft timing isn't where the computer wants it. Very often caused by low or dirty engine oil, a sticking timing solenoid, or a stretched timing chain. Check the oil level first.`, "medium");
  }
};
camTiming("P0010", "A", 1, "circuit"); camTiming("P0011", "A", 1, "advanced"); camTiming("P0012", "A", 1, "retarded");
camTiming("P0013", "B", 1, "circuit"); camTiming("P0014", "B", 1, "advanced"); camTiming("P0015", "B", 1, "retarded");
camTiming("P0020", "A", 2, "circuit"); camTiming("P0021", "A", 2, "advanced"); camTiming("P0022", "A", 2, "retarded");
camTiming("P0023", "B", 2, "circuit"); camTiming("P0024", "B", 2, "advanced"); camTiming("P0025", "B", 2, "retarded");
const CORR: [string, string][] = [["P0016", "bank 1 sensor A"], ["P0017", "bank 1 sensor B"], ["P0018", "bank 2 sensor A"], ["P0019", "bank 2 sensor B"]];
for (const [code, where] of CORR) {
  add(code, `Crankshaft/camshaft out of sync (${where})`, "The crankshaft and camshaft signals are out of step. This can mean a stretched or jumped timing chain or belt — get it checked soon, because a timing belt that jumps further can wreck the engine. Sometimes it's just a sensor or timing solenoid.", "high");
}
add("P2646", "Rocker arm (VTEC) system performance or stuck off (bank 1)", "The variable valve lift system (e.g. Honda VTEC) isn't switching on. Usually low or dirty oil, or a clogged oil pressure switch/screen. Check the oil level.", "medium");
add("P2647", "Rocker arm (VTEC) system stuck on (bank 1)", "The variable valve lift system is stuck on. Usually an oil pressure switch or solenoid problem.", "medium");

// ---- Catalyst, EVAP, EGR, secondary air (emissions) ---------------------------

add("P0420", "Catalytic converter efficiency low (bank 1)", "The catalytic converter isn't cleaning the exhaust as well as it should. Could be a worn-out converter, but also an exhaust leak or a lazy downstream O₂ sensor. The car drives normally but will fail an emissions test.", "low");
add("P0421", "Warm-up catalytic converter efficiency low (bank 1)", "The small warm-up catalytic converter isn't working well enough. Drives normally; affects emissions.", "low");
add("P0430", "Catalytic converter efficiency low (bank 2)", "The bank 2 catalytic converter isn't cleaning the exhaust well enough. Could be the converter, an exhaust leak or an O₂ sensor. Drives normally.", "low");
add("P0431", "Warm-up catalytic converter efficiency low (bank 2)", "The bank 2 warm-up converter isn't working well enough. Affects emissions only.", "low");
add("P0440", "Fuel vapor (EVAP) system problem", "The system that traps gasoline vapor from the tank has a problem. Often as simple as a loose or worn gas cap.", "low");
add("P0441", "EVAP incorrect purge flow", "The valve that feeds stored fuel vapor into the engine isn't flowing correctly. Usually the purge valve.", "low");
add("P0442", "EVAP small leak detected", "A small leak was found in the fuel-vapor system. Very often a gas cap that isn't tight or has a worn seal, otherwise a cracked EVAP hose.", "low");
add("P0443", "EVAP purge valve circuit", "Electrical fault with the purge valve that feeds fuel vapor to the engine.", "low");
add("P0444", "EVAP purge valve circuit open", "The purge valve's wiring is open (broken wire or failed valve).", "low");
add("P0445", "EVAP purge valve circuit shorted", "The purge valve's wiring is shorted, or the valve has failed.", "low");
add("P0446", "EVAP vent valve circuit", "Problem with the vent valve that lets the fuel-vapor system breathe. Can make refueling difficult (pump keeps clicking off).", "low");
add("P0447", "EVAP vent valve circuit open", "The vent valve's wiring is open (broken wire or failed valve).", "low");
add("P0448", "EVAP vent valve circuit shorted", "The vent valve's wiring is shorted, or the valve has failed.", "low");
add("P0449", "EVAP vent valve/solenoid circuit", "Electrical fault with the fuel-vapor vent solenoid.", "low");
add("P0455", "EVAP large leak detected", "A big leak in the fuel-vapor system. Most often the gas cap is missing or loose; otherwise a disconnected hose.", "low");
add("P0456", "EVAP very small leak detected", "A tiny leak in the fuel-vapor system — often a gas cap seal or a small cracked hose. Tighten the cap first.", "low");
add("P0457", "EVAP leak — gas cap loose or off", "The computer thinks the gas cap is loose or missing. Tighten it until it clicks; the light usually goes off by itself after a few drives.", "low");
add("P0496", "EVAP high purge flow", "Fuel vapor is flowing into the engine when it shouldn't — usually a purge valve stuck open. Can cause rough starts right after refueling.", "low");
add("P0497", "EVAP low purge flow", "Not enough fuel vapor is flowing to the engine — a blocked hose or stuck purge valve.", "low");
add("P0498", "EVAP vent control circuit low", "The fuel-vapor vent valve circuit voltage is too low.", "low");
add("P0499", "EVAP vent control circuit high", "The fuel-vapor vent valve circuit voltage is too high.", "low");
add("P2400", "EVAP leak detection pump control circuit open", "The small pump that tests the fuel-vapor system for leaks has an open circuit.", "low");
add("P2401", "EVAP leak detection pump control circuit low", "The leak detection pump circuit voltage is too low.", "low");
add("P2402", "EVAP leak detection pump control circuit high", "The leak detection pump circuit voltage is too high.", "low");
add("P2404", "EVAP leak detection pump sense circuit range/performance", "The leak detection pump's feedback doesn't make sense — often the pump itself.", "low");
add("P0400", "EGR flow problem", "The exhaust gas recirculation (EGR) system, which feeds a little exhaust back into the engine to cut emissions, isn't flowing right.", "low");
add("P0401", "EGR flow insufficient", "Not enough exhaust gas is being recirculated — the EGR valve or its passages are often clogged with carbon. Can cause pinging under load.", "low");
add("P0402", "EGR flow excessive", "Too much exhaust is being recirculated — often an EGR valve stuck open. Can cause rough idle or stalling.", "medium");
add("P0403", "EGR control circuit", "Electrical fault with the EGR valve or its solenoid.", "low");
add("P0404", "EGR range/performance", "The EGR valve isn't opening the amount the computer asks for.", "low");
add("P0405", "EGR position sensor A — signal too low", "The EGR valve position sensor reads too low — wiring or a failed valve.", "low");
add("P0406", "EGR position sensor A — signal too high", "The EGR valve position sensor reads too high — wiring or a failed valve.", "low");
add("P0410", "Secondary air injection system", "The pump that blows fresh air into the exhaust during cold starts (to cut emissions) has a problem.", "low");
add("P0411", "Secondary air injection incorrect flow", "The cold-start air pump isn't moving the right amount of air — a failed pump or stuck check valve.", "low");
add("P0412", "Secondary air switching valve A circuit", "Electrical fault with the valve for the cold-start air pump.", "low");
add("P0418", "Secondary air pump relay A circuit", "Electrical fault with the relay that powers the cold-start air pump.", "low");

// ---- Turbo / boost ---------------------------------------------------------------

add("P0234", "Turbo overboost", "The turbocharger is making more boost than it should. Ease off: too much boost can damage the engine. Often a stuck wastegate or boost control solenoid.", "high");
add("P0299", "Turbo underboost", "The turbo isn't making enough boost, so power is down. Often a leaking intercooler hose, a stuck wastegate or a worn turbo.", "medium");
add("P0243", "Turbo wastegate solenoid A", "Electrical fault with the solenoid that controls turbo boost.", "medium");

// ---- Cooling and temperatures ----------------------------------------------------

add("P0125", "Engine takes too long to warm up (fuel control)", "The engine isn't reaching normal temperature soon enough. Most often a thermostat stuck open; sometimes a bad coolant sensor or low coolant.", "low");
add("P0126", "Engine not warm enough for stable operation", "Coolant temperature stays below normal. Usually a thermostat stuck open.", "low");
add("P0127", "Intake air temperature too high", "Air going into the engine is hotter than it should be — often an intercooler problem on turbo engines.", "medium");
add("P0128", "Thermostat stuck open (engine running cold)", "The engine runs cooler than it should, so the heater is weak and mileage worse. Usually a thermostat stuck open — not urgent, but cheap to fix.", "low");
add("P0217", "Engine overheating", "The engine is too hot. Pull over safely and switch the engine off, then check the coolant once it has cooled (never open a hot radiator cap). Driving an overheating engine can destroy it.", "high");
add("P0218", "Transmission fluid overheating", "The transmission fluid is too hot. Let the car cool down; avoid towing or hard driving. Check the transmission fluid level.", "high");
add("P0219", "Engine overspeed", "The engine has revved past its safe limit. Avoid over-revving — it can damage the engine.", "medium");
add("P0480", "Cooling fan 1 control circuit", "Electrical fault with the radiator cooling fan. Watch the temperature gauge, especially in traffic — the engine may overheat.", "medium");
add("P0481", "Cooling fan 2 control circuit", "Electrical fault with the second radiator fan. Watch the temperature gauge in traffic.", "medium");
add("P0691", "Cooling fan 1 control circuit low", "The radiator fan control circuit voltage is too low. Watch the temperature gauge.", "medium");
add("P0692", "Cooling fan 1 control circuit high", "The radiator fan control circuit voltage is too high. The fan may run all the time.", "low");
add("P0597", "Thermostat heater control circuit open", "Some engines heat the thermostat electrically to fine-tune engine temperature; that heater circuit is open. Usually a thermostat replacement.", "low");
add("P2181", "Cooling system performance", "The engine isn't reaching or holding the right temperature. Check the coolant level; often the thermostat or a coolant sensor.", "medium");

// ---- Oil, speed, electrical ------------------------------------------------------

add("P0524", "Engine oil pressure too low", "Oil pressure is too low. Stop the engine as soon as it's safe and check the oil level. Running without oil pressure can destroy an engine within minutes.", "high");
add("P0500", "Vehicle speed sensor", "The computer isn't getting a speed signal. The speedometer, cruise control and automatic shifting may misbehave; ABS may switch off.", "medium");
add("P0501", "Vehicle speed sensor range/performance", "The speed signal doesn't make sense. The speedometer and shifting may be affected.", "medium");
add("P0502", "Vehicle speed sensor signal low", "The speed sensor signal is too low or missing.", "medium");
add("P0503", "Vehicle speed sensor signal erratic", "The speed signal is jumping around — often a damaged sensor or wiring.", "medium");
add("P0571", "Brake switch A circuit", "The brake pedal switch isn't reporting correctly. Cruise control may not work, and brake lights may be affected — check they come on.", "medium");
add("P0560", "System voltage problem", "The car's electrical voltage isn't normal. Check the battery, its terminals and the alternator.", "medium");
add("P0561", "System voltage unstable", "The electrical voltage is jumping around — loose battery terminals or a failing alternator.", "medium");
add("P0562", "System voltage low", "Battery voltage is low. Often a weak battery or a failing alternator; the car may not restart next time.", "medium");
add("P0563", "System voltage high", "Voltage is too high — the alternator may be overcharging, which can damage the battery and electronics.", "medium");
add("P0615", "Starter relay circuit", "Electrical fault in the starter relay circuit. The car may not crank.", "medium");
add("P0620", "Alternator control circuit", "The engine computer can't control the alternator properly. The battery may not charge.", "medium");
add("P0621", "Alternator warning lamp circuit", "Fault in the alternator 'L' (lamp) circuit. The battery may not be charging.", "medium");
add("P0622", "Alternator field control circuit", "Fault in the alternator's field control. The battery may not charge — check voltage.", "medium");
add("P0641", "Sensor reference voltage A circuit open", "The 5-volt supply shared by several sensors has a fault, so several readings may be wrong at once. Often one shorted sensor pulling the supply down.", "medium");
add("P0651", "Sensor reference voltage B circuit open", "A 5-volt supply shared by several sensors has a fault. Several readings may be wrong at once.", "medium");
add("P0645", "A/C clutch relay control circuit", "Electrical fault with the A/C compressor relay. The air conditioning may not work.", "low");
add("P0650", "Check-engine lamp control circuit", "The check-engine light's own circuit has a fault, so the light may not show other problems.", "low");
add("P0685", "Engine computer power relay control circuit open", "Fault in the relay that powers the engine computer. Can cause no-start or stalling.", "medium");

// ---- Engine computer ---------------------------------------------------------------

add("P0600", "Computer communication link", "The engine computer has an internal communication fault.", "medium");
add("P0601", "Engine computer memory checksum error", "The engine computer's software memory failed its self-check. Usually needs reprogramming or replacing the computer.", "medium");
add("P0602", "Engine computer programming error", "The engine computer isn't programmed correctly — usually needs a software reflash.", "medium");
add("P0603", "Engine computer keep-alive memory error", "The computer lost its stored learning — very common after a battery was disconnected or went flat. Often clears itself.", "low");
add("P0604", "Engine computer RAM error", "The engine computer's working memory failed its self-check.", "medium");
add("P0605", "Engine computer ROM error", "The engine computer's program memory failed its self-check.", "medium");
add("P0606", "Engine computer processor fault", "The engine computer has detected an internal fault. Check battery and ground connections first; otherwise the computer may need replacing.", "medium");
add("P0607", "Control module performance", "The engine computer isn't performing correctly internally.", "medium");
add("P0630", "VIN not programmed or mismatch", "The engine computer doesn't have the car's VIN stored — common after a computer replacement. Needs programming.", "low");
add("P2610", "Engine computer internal engine-off timer", "The computer's internal timer (used for tests while the car is off) isn't working right. Usually a software update fixes it.", "low");

// ---- Automatic transmission -----------------------------------------------------

add("P0700", "Transmission computer has a fault stored", "The transmission computer has stored its own trouble code. This code just says 'look there' — reading the transmission's code needs a scan tool that talks to the transmission computer.", "medium");
add("P0715", "Transmission input speed sensor circuit", "The sensor that measures how fast the transmission's input is turning has a fault. Shifting may be harsh or erratic.", "medium");
add("P0716", "Transmission input speed sensor range/performance", "The transmission input speed signal doesn't make sense. Shifting may be erratic.", "medium");
add("P0717", "Transmission input speed sensor — no signal", "No signal from the transmission input speed sensor. The transmission may stay in one gear (limp mode).", "medium");
add("P0718", "Transmission input speed sensor intermittent", "The transmission input speed signal keeps dropping out — often a connector problem.", "medium");
add("P0720", "Transmission output speed sensor circuit", "The sensor that measures the transmission's output speed has a fault. The speedometer and shifting may be affected.", "medium");
add("P0721", "Transmission output speed sensor range/performance", "The transmission output speed signal doesn't make sense.", "medium");
add("P0722", "Transmission output speed sensor — no signal", "No signal from the transmission output speed sensor. Shifting and the speedometer may not work properly.", "medium");
add("P0723", "Transmission output speed sensor intermittent", "The transmission output speed signal keeps dropping out.", "medium");
add("P0725", "Engine speed input circuit", "The transmission computer isn't getting a proper engine-speed signal.", "medium");
add("P0730", "Incorrect gear ratio", "Engine speed and wheel speed don't match the gear the transmission should be in — usually slipping. Check the transmission fluid; continued driving can damage the transmission.", "high");
for (let g = 1; g <= 5; g++) {
  add(p(0x0730 + g), `Gear ${g} incorrect ratio (slipping)`, `The transmission isn't holding ${ordinal(g)} gear properly — it's slipping. Check the fluid level and condition; continued driving can damage the transmission.`, "high");
}
add("P0736", "Reverse incorrect ratio (slipping)", "The transmission isn't holding reverse properly. Check the fluid; get it looked at soon.", "high");
add("P0740", "Torque converter clutch circuit", "The torque converter clutch (which locks the engine to the transmission at cruise to save fuel) has an electrical fault. Mileage drops; the transmission may run hotter.", "medium");
add("P0741", "Torque converter clutch stuck off", "The torque converter clutch isn't locking up. Mileage drops and the transmission runs hotter. Check the fluid.", "medium");
add("P0742", "Torque converter clutch stuck on", "The torque converter clutch won't release. The car may stall when stopping, like a manual without the clutch pressed.", "high");
add("P0743", "Torque converter clutch electrical", "Electrical fault with the torque converter clutch solenoid.", "medium");
add("P0744", "Torque converter clutch intermittent", "The torque converter clutch circuit keeps cutting in and out.", "medium");
add("P0745", "Pressure control solenoid A", "The solenoid that sets the transmission's hydraulic pressure has a fault. Shifts may be harsh or soft.", "medium");
add("P0746", "Pressure control solenoid A performance or stuck off", "The transmission pressure control solenoid isn't working properly. Shifting may be affected.", "medium");
add("P0747", "Pressure control solenoid A stuck on", "The transmission pressure control solenoid is stuck on. Shifts may be harsh.", "medium");
add("P0748", "Pressure control solenoid A electrical", "Electrical fault with the transmission pressure control solenoid. Shifts may be harsh.", "medium");
for (const [letter, start] of [["A", 0x0750], ["B", 0x0755], ["C", 0x0760], ["D", 0x0765], ["E", 0x0770]] as [string, number][]) {
  const base = `Shift solenoids are electric valves inside the automatic transmission that change gears.`;
  add(p(start), `Shift solenoid ${letter} problem`, `${base} Solenoid ${letter} has a fault; the transmission may stay in one gear (limp mode).`, "medium");
  add(p(start + 1), `Shift solenoid ${letter} performance or stuck off`, `${base} Solenoid ${letter} isn't working when it should. Often low or dirty fluid, or a failed solenoid.`, "medium");
  add(p(start + 2), `Shift solenoid ${letter} stuck on`, `${base} Solenoid ${letter} seems stuck on. Shifting will be wrong; check the fluid.`, "medium");
  add(p(start + 3), `Shift solenoid ${letter} electrical`, `${base} Solenoid ${letter} has an electrical fault — the solenoid, its wiring or connector.`, "medium");
  add(p(start + 4), `Shift solenoid ${letter} intermittent`, `${base} Solenoid ${letter}'s circuit keeps cutting in and out.`, "medium");
}
add("P0780", "Shift malfunction", "The transmission didn't shift the way it was told to. Check the fluid level; often a solenoid or internal problem.", "medium");
add("P0781", "1–2 shift malfunction", "The shift from 1st to 2nd isn't happening correctly.", "medium");
add("P0782", "2–3 shift malfunction", "The shift from 2nd to 3rd isn't happening correctly.", "medium");
add("P0783", "3–4 shift malfunction", "The shift from 3rd to 4th isn't happening correctly.", "medium");
add("P0784", "4–5 shift malfunction", "The shift from 4th to 5th isn't happening correctly.", "medium");
add("P0841", "Transmission fluid pressure sensor A range/performance", "The transmission fluid pressure reading doesn't make sense. Check the fluid level.", "medium");
add("P0868", "Transmission fluid pressure low", "Transmission fluid pressure is too low — often low fluid. Low pressure lets clutches slip and burn; get it checked before driving far.", "high");

// ---- Diesel aftertreatment, hybrid -----------------------------------------------

add("P2002", "Diesel particulate filter efficiency low (bank 1)", "The soot filter (DPF) isn't trapping soot as well as it should — it may be cracked or the sensor may be faulty.", "medium");
add("P2463", "Diesel particulate filter soot build-up", "The soot filter is clogging up. A long highway drive often lets it clean itself (regenerate); if not, it needs a service clean.", "medium");
add("P242F", "Diesel particulate filter ash build-up", "Ash (which can't be burned off) has filled the soot filter. It needs cleaning or replacement.", "medium");
add("P20EE", "SCR NOx catalyst efficiency low (bank 1)", "The diesel exhaust system that uses DEF (AdBlue) to cut NOx isn't working well enough. Often poor-quality DEF or a failing catalyst/sensor.", "medium");
add("P203F", "DEF (AdBlue) level too low", "The diesel exhaust fluid tank is low. Top it up — many cars limit speed or refuse to restart if it runs empty.", "medium");
add("P20B9", "DEF heater circuit", "The heater that keeps diesel exhaust fluid from freezing has an electrical fault.", "low");
add("P0A80", "Replace hybrid battery pack", "The hybrid battery has weak cells. The car usually still drives, but power and mileage drop. Have the hybrid battery tested.", "medium");
add("P0AA6", "Hybrid battery isolation fault", "High-voltage electricity may be leaking to the car's body. This is a safety issue: don't touch orange cables and have it checked right away.", "high");

// ---- Network (U) and chassis (C) generic codes ---------------------------------

add("U0001", "High-speed CAN network problem", "The car's main data network (which lets the computers talk to each other) has a fault. Several warning lights may come on at once. Often a wiring or connector problem, or a low battery.", "medium");
add("U0073", "Control module network 'bus off'", "A computer stopped talking on the car's data network. Often wiring, a connector or a failing module.", "medium");
const LOST: [string, string, Severity][] = [
  ["U0100", "engine computer (ECM/PCM)", "high"],
  ["U0101", "transmission computer (TCM)", "medium"],
  ["U0121", "ABS (anti-lock brake) module", "medium"],
  ["U0140", "body control module", "medium"],
  ["U0151", "airbag (restraints) module", "high"],
  ["U0155", "instrument cluster", "medium"],
  ["U0164", "climate control (HVAC) module", "low"],
];
for (const [code, module, sev] of LOST) {
  add(code, `Lost communication with ${module}`, `The car's computers talk over a data network; this one stopped hearing from the ${module}. Often a low battery, a loose connector, or a failed module.${module.startsWith("airbag") ? " The airbags may not deploy until it's fixed." : ""}`, sev);
}
add("U0401", "Invalid data from engine computer", "Another module received data from the engine computer that doesn't make sense. Often caused by an engine computer fault code — check those first.", "medium");
add("U0415", "Invalid data from ABS module", "Another module received nonsense data from the ABS module — often caused by a wheel speed sensor problem.", "medium");
for (const [code, wheel] of [["C0035", "left front"], ["C0040", "right front"], ["C0045", "left rear"], ["C0050", "right rear"]]) {
  add(code, `Wheel speed sensor circuit (${wheel})`, `The ${wheel} wheel speed sensor has a fault. Anti-lock brakes (ABS) and traction control may be switched off — normal braking still works, but brake gently on slippery roads.`, "medium");
}

// ---- lookup ----------------------------------------------------------------------

const SYSTEMS: Record<string, string> = { P: "Powertrain", C: "Chassis", B: "Body", U: "Network" };
const P_AREAS: Record<string, string> = {
  "0": "fuel, air or emissions control",
  "1": "fuel and air metering",
  "2": "fuel and air metering (injectors)",
  "3": "ignition system or misfire",
  "4": "emissions control",
  "5": "speed, idle control or inputs",
  "6": "computer or output circuits",
  "7": "transmission",
  "8": "transmission",
  "9": "transmission",
  A: "hybrid / electric drive",
  B: "hybrid / electric drive",
  C: "hybrid / electric drive",
};

function isManufacturerSpecific(code: string): boolean {
  const sys = code[0];
  const d1 = code[1];
  if (sys === "P") return d1 === "1" || (d1 === "3" && "0123".includes(code[2]));
  return d1 === "1" || d1 === "2";
}

export function explainCode(raw: string): CodeExplanation {
  const code = raw.trim().toUpperCase();
  const system = SYSTEMS[code[0]] ?? "Unknown";
  const entry = D[code];
  if (entry) {
    return { code, title: entry[0], meaning: entry[1], severity: entry[2], known: true, system, category: system };
  }
  const maker = isManufacturerSpecific(code);
  const area = code[0] === "P" ? P_AREAS[code[2]] : undefined;
  const what = area ? `${system.toLowerCase()} — ${area}` : system.toLowerCase();
  return {
    code,
    title: maker ? `Manufacturer-specific ${system.toLowerCase()} code` : `${system} code (${area ?? "general"})`,
    meaning: maker
      ? `This code's meaning depends on the car's brand, so it isn't in the built-in list. It relates to: ${what}. Search "${code}" with your car's make for the exact meaning.`
      : `This standard code isn't in the built-in list. It relates to: ${what}. Search "${code}" for the exact meaning.`,
    severity: null,
    known: false,
    system,
    category: maker ? "Manufacturer-specific" : "Generic",
  };
}

/** Codes whose number or title contains the query, for the menu's code lookup. */
export function searchCodes(query: string, limit = 8): CodeExplanation[] {
  const q = query.trim().toUpperCase();
  if (!q) return [];
  if (/^[PCBU][0-9A-F]{4}$/.test(q)) return [explainCode(q)];
  const out: CodeExplanation[] = [];
  for (const code of Object.keys(D).sort()) {
    if (code.includes(q) || D[code][0].toUpperCase().includes(q)) {
      out.push(explainCode(code));
      if (out.length >= limit) break;
    }
  }
  return out;
}

export const DICTIONARY_SIZE = Object.keys(D).length;

function ordinal(n: number): string {
  return n === 1 ? "1st" : n === 2 ? "2nd" : n === 3 ? "3rd" : `${n}th`;
}
