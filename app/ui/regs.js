'use strict';
// Every registration the pictures know. `at` is where a registration sits on its airline's picture (x, y, width, height),
// `cols` how many stand side by side in the strip img/<code>-regs.webp. Without them each jet has a picture of its own.
// An airline with more than one paint has them in `paints`, each with its own picture, strip and registrations.
const FLEETS = [
  { code: 'UAL', airline: 'United Airlines', first: 'N17401', at: [815, 486, 67, 34], cols: 29, regs: 'N17401 N17402 N17403 N17405 N17406 N17407 N17408 N17410 N17411 N17413 N17414 N17417 N17418 N17420 N17421 N17422 N17423 N17425 N17427 N17428 N17429 N17430 N17431 N17432 N17433 N17435 N17436 N17437 N17438 N17441 N17443 N17444 N17448 N17452 N17454 N17455 N17456 N17458 N17459 N17460 N17461 N17465 N17467 N17468 N17475 N17477 N17479 N17482 N17485 N17487 N17488 N17491 N17493 N17496 N17497 N17529 N17550 N17557 N17564 N17565 N17566 N17574 N17583 N17589 N17591 N17593 N17594 N17595 N17596 N17597 N17599 N27404 N27419 N27439 N27463 N27464 N27474 N27476 N27515 N27519 N27520 N27526 N27539 N27546 N27568 N27586 N37415 N37440 N37445 N37447 N37449 N37450 N37469 N37472 N37473 N37483 N37484 N37486 N37489 N37490 N37492 N37494 N37516 N37518 N37521 N37522 N37523 N37525 N37527 N37528 N37530 N37531 N37532 N37534 N37535 N37536 N37537 N37538 N37540 N37541 N37542 N37545 N37547 N37548 N37549 N37551 N37553 N37554 N37555 N37556 N37560 N37561 N37562 N37563 N37567 N37577 N47412 N47434 N47446 N47453 N47457 N47462 N47470 N47517 N47524 N47533 N47569 N47570 N57409 N57416 N57451 N57466 N57478 N57480 N67481 N77426 N77471 N77543 N77544 N77552 N77558 N77559 N77571 N77572 N77573 N77575 N77576 N77578 N77579 N77580 N77581 N77582 N77584 N77585 N77587 N77588 N77590 N77592 N77598 N87442 N97424'.split(' ') },
  { code: 'COR', airline: 'Corendon Dutch Airlines', first: 'PH-CDP', regs: 'PH-CDP PH-CDR'.split(' ') },
  { code: 'THY', airline: 'Turkish Airlines', first: 'TC-LYA', at: [855, 495, 82, 39], cols: 5, regs: 'TC-LYA TC-LYB TC-LYC TC-LYD TC-LYE'.split(' ') },
  { code: 'AMX', airline: 'Aeromexico', first: 'N115AM', at: [874, 488, 74, 39], cols: 27, regs: 'N115AM N469AM N499AM N569AM N769AM N804AM N837AM N838AM N866AM N867AM N891AM N959AM N974AM XA-AMF XA-BBB XA-GPS XA-HSB XA-IMH XA-JGQ XA-JSO XA-MFO XA-MIJ XA-MJJ XA-MKJ XA-NNN XA-SGP XA-SRB XA-SRK'.split(' ') },
  { code: 'CMP', airline: 'Copa Airlines', first: 'HP-9901CMP', at: [820, 549, 99, 37], cols: 20, regs: 'HP-9901CMP HP-9902CMP HP-9903CMP HP-9904CMP HP-9905CMP HP-9906CMP HP-9907CMP HP-9908CMP HP-9909CMP HP-9910CMP HP-9911CMP HP-9912CMP HP-9913CMP HP-9914CMP HP-9915CMP HP-9916CMP HP-9917CMP HP-9918CMP HP-9919CMP HP-9920CMP HP-9921CMP HP-9922CMP HP-9923CMP HP-9924CMP HP-9925CMP HP-9928CMP HP-9929CMP HP-9930CMP HP-9931CMP HP-9932CMP'.split(' ') },
  { code: 'ASA', airline: 'Alaska Airlines', first: 'N918AK', at: [758, 474, 74, 36], cols: 27, regs: 'N703AL N704AL N705AL N706AL N707AL N708AL N709AL N712AL N713AL N716AL N719AL N720AL N722AL N723AL N724AL N725AL N729AL N731AL N732AL N733AL N734AL N738AL N903AK N912AK N913AK N915AK N917AK N918AK N919AK N920AK N921AK N924AK N926AK N928AK N929AK N931AK N934AK N935AK N936AK N937AK N938AK N941AK N942AK N943AK N946AK N947AK N948AK N949AK N952AK N953AK N954AK N955AK N956AK N958AK N960AK N961AK N962AK N963AK N964AK N966AK N967AK N968AK N969AK N971AK N972AK N973AK N974AK N975AK N976AK N977AK N978AK N979AK N982AK N983AK N984AK N990AK'.split(' ') },
  { code: 'ICE', airline: 'Icelandair', first: 'TF-ICD', regs: 'TF-ICA TF-ICB TF-ICC TF-ICD'.split(' ') },
  { code: 'FDB', airline: 'flydubai', first: 'A6-FNA', at: [733, 520, 64, 36], cols: 3, regs: 'A6-FNA A6-FNB A6-FNC'.split(' ') },
  { code: 'LNI', airline: 'Lion Air', first: 'PK-LRF', regs: 'PK-LRF PK-LRG PK-LRH PK-LRI'.split(' ') },
  { code: 'VSV', airline: 'SCAT Airlines', first: 'UP-B3727', regs: 'UP-B3726 UP-B3727 UP-B3738 UP-B3739 UP-B3740'.split(' ') },
  { code: 'ATC', airline: 'Air Tanzania', first: '5H-TCP', regs: '5H-TCP 5H-TCQ'.split(' ') },
];
const PAINTS = {
  UAL: ['Evo Blue', { name: 'Wavy Gold', code: 'UALG', at: [836, 558, 70, 32], cols: 14, regs: 'N67501 N37502 N27503 N37504 N47505 N37506 N37507 N37508 N27509 N37510 N27511 N47512 N37513 N37514'.split(' ') }],
  COR: ['Standard', { name: 'Tattoo', code: 'CORT', regs: ['PH-CDQ'] }],
  AMX: ['Standard', { name: 'New Livery', code: 'AMXN', regs: ['XA-MAZ'] }, { name: 'Kukulcán', code: 'AMXK', regs: ['XA-GQS'] }],
  CMP: ['Standard', { name: 'Hazlo a Tiempo', code: 'CMPH', regs: ['HP-9926CMP'] }, { name: 'Live for More', code: 'CMPL', regs: ['HP-9927CMP'] }],
  ASA: ['Standard', { name: 'West Coast Wonders', code: 'ASAO', regs: ['N932AK'] }, { name: 'Seattle Kraken', code: 'ASAK', regs: ['N933AK'] }, { name: 'Seattle Mariners', code: 'ASAM', regs: ['N710AL'] }, { name: 'Seattle World Cup 2026', code: 'ASAW', regs: ['N985AK'] }],
};
for (const f of FLEETS) if (PAINTS[f.code]) { const [name, ...more] = PAINTS[f.code]; f.paints = [{ name, code: f.code, at: f.at, cols: f.cols, regs: f.regs }, ...more]; f.regs = f.paints.flatMap(p => p.regs); }
const paintOf = (f, r) => f.paints?.find(p => p.regs.includes(r)) || f;
