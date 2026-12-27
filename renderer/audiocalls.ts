// Audio catalogue extensions and read-only observations. Race rules remain in the engine.
const AudioCallsLib = (function (root: any) {
  // any: the page's window or Node's globalThis, which the module hangs its global on
  const numeric = (v: unknown, fallback: number, lo: number, hi: number) =>
    v === '' || v == null || !Number.isFinite(Number(v)) ? fallback : Math.max(lo, Math.min(hi, Number(v)));
  const SETTINGS = {
    fuelLow: [25, 1, 99],
    fuelReset: [50, 2, 100],
    fuelRange: [3, 0.1, 100],
    fuelSamples: [5, 3, 20],
    paceLaps: [2, 1, 20],
    paceHysteresis: [0.2, 0, 10],
    summaryEvery: [5, 1, 1000],
    summarySeconds: [60, 5, 3600],
    spokenDecimals: [2, 2, 3],
    queueAge: [12, 0, 120],
    leadEvery: [10, 2, 1000]
  };
  const cleanSettings = (s: Record<string, unknown> | null | undefined) =>
    Object.fromEntries(Object.entries(SETTINGS).map(([k, [d, lo, hi]]) => [k, numeric(s && s[k], d, lo, hi)]));
  const definitions: [string, string, string, string[], string[], boolean][] = [
    [
      'resourceblocked',
      'Resource Systems',
      'Service blocked by exhausted supplies',
      ['driver', 'resourcejob', 'resource', 'resourceowner'],
      ['{driver}, not enough {resource}. The work has to wait.', '{resourcejob} on hold for {driver}: not enough {resource}.'],
      true
    ],
    [
      'servicestart',
      'Pits & Service Stop',
      'Service Stop started',
      ['driver', 'servicetotal'],
      ['{driver}, your stop takes {servicetotal}.', 'Stop started for {driver}: {servicetotal}.'],
      false
    ],
    [
      'servicecountdown',
      'Pits & Service Stop',
      'Service countdown',
      ['driver', 'serviceremaining'],
      ['{driver}, {serviceremaining} to go.', '{serviceremaining} left, {driver}.'],
      false
    ],
    [
      'serviceready',
      'Pits & Service Stop',
      'Ready to leave the pits',
      ['driver'],
      ['{driver}, go, go, go!', '{driver}, you can go!', 'Stop done, {driver}. Go!'],
      true
    ],
    [
      'serviceearly',
      'Pits & Service Stop',
      'Released early',
      ['driver'],
      ['{driver} left too early.', 'Too soon, {driver}! The stop was not finished.'],
      true
    ],
    [
      'pitheld',
      'Pits & Service Stop',
      'Pit exit held',
      ['driver', 'releasecondition'],
      ['{driver}, wait. The pit exit is closed.', 'Hold it, {driver}. The pit exit is closed.'],
      true
    ],
    [
      'pitclear',
      'Pits & Service Stop',
      'Pit exit hold lifted',
      ['driver'],
      ['{driver}, the pit exit is open.', 'Pit exit open. You can go, {driver}.'],
      true
    ],
    [
      'fuelrange',
      'Fuel Systems',
      'Fuel range warning',
      ['driver', 'fuellaps'],
      ['{driver}, fuel for about {fuellaps} laps.', 'About {fuellaps} laps of fuel left, {driver}.'],
      false
    ],
    [
      'fuelfinish',
      'Fuel Systems',
      'Insufficient fuel to finish',
      ['driver', 'fuellaps', 'lapsremaining'],
      ['{driver}, you do not have enough fuel to finish.', 'Not enough fuel to finish, {driver}. {lapsremaining} laps to go.'],
      true
    ],
    [
      'penaltyconsequence',
      'Penalty Systems',
      'Penalty points and consequence',
      ['driver', 'pointsadded', 'pointstotal', 'penaltytime', 'penaltylaps', 'requiredstop', 'consequence'],
      ['Penalty for {driver}: {consequence}.', '{driver}, you have a penalty: {consequence}.'],
      true
    ],
    [
      'penaltyupgrade',
      'Penalty Systems',
      'Unserved pit penalty upgraded',
      ['driver', 'requiredstop'],
      ['{driver}, your penalty is now {requiredstop}.', 'The penalty for {driver} goes up to {requiredstop}.'],
      true
    ],
    [
      'safetyout',
      'Flags & Safety Car',
      'Safety Car deployed',
      [],
      ['Safety Car! Slow down.', 'The Safety Car is out. No overtaking.'],
      true
    ],
    [
      'safetyin',
      'Flags & Safety Car',
      'Safety Car in',
      [],
      ['The Safety Car is in. Green, green!', 'Safety Car in. We are racing again!'],
      true
    ],
    [
      'redlap',
      'Flags & Safety Car',
      'Red-flag lap excluded',
      ['driver', 'lap', 'reason'],
      ['{driver}, lap {lap} does not count as a best lap.', 'Lap {lap} of {driver} does not count: red flag.'],
      false
    ],
    [
      'restart',
      'Flags & Safety Car',
      'Restart countdown',
      [],
      ['Get ready for the restart.', 'Back to the grid. We are about to restart.'],
      true
    ],
    [
      'tyreunavailable',
      'Tyre Wear Systems',
      'Requested tyre unavailable',
      ['driver', 'requestedtyre'],
      ['{driver}, there are no {requestedtyre} tyres left.', 'No more {requestedtyre} tyres for {driver}.'],
      true
    ],
    [
      'tyrefallback',
      'Tyre Wear Systems',
      'Fallback tyre fitted',
      ['driver', 'requestedtyre', 'tyre'],
      ['No {requestedtyre} tyres left. {driver} gets {tyre} tyres.', '{driver} gets {tyre} tyres instead of {requestedtyre}.'],
      true
    ],
    [
      'mandatorydue',
      'Tyre Wear Systems',
      'Mandatory stop outstanding',
      ['driver', 'stopsremaining', 'requirement'],
      ['{driver}, do not forget: {requirement}.', 'Still to do for {driver}: {requirement}.'],
      false
    ],
    [
      'mandatorymet',
      'Tyre Wear Systems',
      'Mandatory stop requirements met',
      ['driver'],
      ['{driver} has made the mandatory stops.', 'Mandatory stops done for {driver}.'],
      false
    ],
    [
      'mandatorymissed',
      'Tyre Wear Systems',
      'Mandatory stop missed',
      ['driver', 'consequence'],
      ['{driver} missed a mandatory stop. {consequence}.', 'Mandatory stop not made by {driver}. {consequence}.'],
      true
    ],
    [
      'weatherdue',
      'Weather Systems',
      'Weather tyre-change deadline',
      ['driver', 'tyre', 'deadline'],
      ['{driver}, wrong tyres. Change within {deadline} laps.', '{driver}, you have {deadline} laps to change tyres.'],
      true
    ],
    [
      'pushstate',
      'Push & Save Systems',
      'Entered Push',
      ['driver', 'pace', 'pacedelta'],
      ['{driver} is pushing.', '{driver} turns up the pace.'],
      false
    ],
    [
      'savestate',
      'Push & Save Systems',
      'Entered Save',
      ['driver', 'pace', 'pacedelta'],
      ['{driver} is saving.', '{driver} takes it easy to save fuel and tyres.'],
      false
    ],
    [
      'normalstate',
      'Push & Save Systems',
      'Returned to Normal',
      ['driver', 'pace'],
      ['{driver} is back to normal pace.', 'Normal pace again for {driver}.'],
      false
    ],
    [
      'systemchanged',
      'Race control',
      'Race System switched',
      ['system', 'enabled'],
      ['{system} is now {enabled}.', 'Race control turns {system} {enabled}.'],
      false
    ],
    ['reinstated', 'Race control', 'Driver reinstated', ['driver'], ['{driver} is back in the race.', '{driver} may race again.'], true],
    [
      'lapinvalid',
      'Race control',
      'Lap invalidated',
      ['driver', 'lap'],
      ['{driver}, lap {lap} does not count.', 'Lap {lap} of {driver} is taken away.'],
      true
    ],
    [
      'laprestored',
      'Race control',
      'Lap validity restored',
      ['driver', 'lap'],
      ['{driver}, lap {lap} counts again.', 'Lap {lap} of {driver} is given back.'],
      true
    ],
    ['resultsfinal', 'Results & championship', 'Results finalised', [], ['The results are final.', 'The results are official.'], false],
    [
      'resultcorrected',
      'Results & championship',
      'Classification corrected',
      [],
      ['The order has changed.', 'There is a change in the results.'],
      true
    ],
    [
      'classleader',
      'Multi-Class Racing',
      'New class leader',
      ['driver', 'classname'],
      ['{driver} leads {classname}.', 'New leader in {classname}: {driver}.'],
      true
    ],
    [
      'classwinner',
      'Multi-Class Racing',
      'Confirmed class winner',
      ['driver', 'classname'],
      ['{driver} wins {classname}!', 'The winner in {classname}: {driver}!'],
      true
    ],
    [
      'finalwinner',
      'Results & championship',
      'Confirmed winner',
      ['driver'],
      ['It is official: {driver} wins!', '{driver} is the winner! Congratulations!'],
      true
    ],
    [
      'roundpoints',
      'Results & championship',
      'Championship points awarded',
      ['driver', 'roundpoints', 'championshippoints', 'championshipposition'],
      [
        '{driver} scores {roundpoints} points and now has {championshippoints}.',
        '{roundpoints} points for {driver}, {championshippoints} in total.'
      ],
      false
    ],
    [
      'champleader',
      'Results & championship',
      'New championship leader',
      ['driver', 'championshippoints'],
      ['{driver} leads the championship!', 'New championship leader: {driver}, with {championshippoints} points!'],
      true
    ],
    [
      'champwinner',
      'Results & championship',
      'Championship winner',
      ['driver', 'championshippoints'],
      ['{driver} is the champion! Congratulations!', 'We have a champion: {driver}!'],
      true
    ],
    [
      'heatpoints',
      'Results & championship',
      'Heat points awarded',
      ['driver', 'heatpoints'],
      ['{heatpoints} points for {driver}.', '{driver} scores {heatpoints} points.'],
      false
    ],
    [
      'hardwarelost',
      'Timing hardware',
      'Timing connection lost',
      ['interface'],
      ['Timing connection lost! Laps are not counted.', 'We lost the timing connection. Please wait.'],
      true
    ],
    [
      'hardwareback',
      'Timing hardware',
      'Timing connection restored',
      ['interface'],
      ['The timing is connected again.', 'Timing is back.'],
      true
    ],
    [
      'laptime',
      'Laps & records',
      'Selected lap times',
      ['driver', 'time', 'lap'],
      ['{driver}, lap {lap}: {time}.', '{time} for {driver} on lap {lap}.'],
      false
    ],
    [
      'racesummary',
      'Progress & milestones',
      'Driver race summary',
      ['driver', 'lapscompleted', 'position', 'gapleader'],
      ['{driver}: {lapscompleted} laps, in {position} place.', '{driver} is {position} after {lapscompleted} laps.'],
      false
    ],
    [
      'weathersummary',
      'Weather Systems',
      'Conditions on request',
      ['weather', 'tracktemp', 'airtemp', 'windspeed', 'winddir'],
      ['Conditions: {weather}. Track {tracktemp}, air {airtemp}.', 'It is {weather}. The track is {tracktemp}.'],
      false
    ],
    [
      'startaborted',
      'Start & session',
      'The start is stopped while the lights are on',
      [],
      ['Start aborted. Please wait.', 'Hold it, drivers. The start is aborted.'],
      true
    ],
    [
      'paused',
      'Start & session',
      'The race is paused without a red flag',
      [],
      ['The race is paused.', 'Hold on, drivers. The race is paused.'],
      true
    ],
    [
      'resumed',
      'Start & session',
      'A paused race goes on without start lights',
      [],
      ['The race is on again.', 'And we are racing again.'],
      true
    ],
    [
      'timeup',
      'Progress & milestones',
      'The time of a timed race is up and the cars finish their lap',
      [],
      ['Time is up! Finish your lap.', 'The clock is at zero. This is your last lap.'],
      true
    ],
    [
      'swapshort',
      'Endurance & driver swaps',
      'Endurance race: a driver finished below the minimum driving time',
      ['driver'],
      ['{driver} did not drive long enough.', 'Not enough driving time for {driver}.'],
      true
    ],
    [
      'failurecleared',
      'Damage & failures',
      'The Race Director takes away a failure',
      ['driver'],
      ['Race control clears the problem for {driver}.', '{driver}, your car is fine again.'],
      true
    ],
    [
      'leftearly',
      'Penalty Systems',
      'A car leaves the pits before the penalty is served',
      ['driver', 'penalty'],
      ['{driver} left too early. The penalty still stands.', 'Too soon, {driver}! You still have a penalty.'],
      true
    ],
    [
      'callsolved',
      'Race control',
      'A track call is solved',
      ['driver', 'lane'],
      ['Lane {lane} is clear.', '{driver} is ready to go again.'],
      false
    ],
    [
      'retired',
      'Race control',
      'A car retires on an empty tank or worn tyres, or by the Race Director',
      ['driver'],
      ['{driver} is out of the race.', 'The race is over for {driver}.', '{driver} retires.'],
      true
    ],
    [
      'adjusted',
      'Race control',
      'The Race Director changes the time, laps or points of a driver',
      ['driver'],
      ['Race control changes the result of {driver}.', 'The result of {driver} is corrected.'],
      true
    ],
    ['qualyend', 'Results & championship', 'Qualifying ends', [], ['Qualifying is finished.', 'That is the end of qualifying.'], true],
    [
      'pole',
      'Results & championship',
      'The fastest driver of qualifying',
      ['driver', 'time'],
      ['{driver} is fastest, with {time}!', '{driver} takes first place in qualifying: {time}!'],
      true
    ],
    [
      'qualyplaces',
      'Results & championship',
      'Second and third in qualifying',
      ['driver', 'position', 'time'],
      ['{position} fastest: {driver}, {time}.', '{driver} is {position} with {time}.'],
      true
    ],
    [
      'practiceend',
      'Results & championship',
      'Practice ends. No winner and no podium',
      [],
      ['Practice is finished.', 'That is the end of practice.'],
      true
    ],
    [
      'sectorbest',
      'Sector times',
      'A driver sets the fastest time of the race in a sector',
      ['driver', 'sector', 'time'],
      ['{driver} is fastest in sector {sector}: {time}!', 'Fastest sector {sector}: {driver}, {time}.', 'Purple sector for {driver}!'],
      true
    ],
    [
      'sectorall',
      'Sector times',
      'One lap with the fastest time in every sector',
      ['driver', 'time'],
      ['{driver} is fastest in all three sectors!', 'Three purple sectors for {driver}. What a lap!'],
      true
    ],
    [
      'sectorpb',
      'Sector times',
      'A driver improves their own best time in a sector',
      ['driver', 'sector', 'time'],
      ['Best sector {sector} for {driver}: {time}.', '{driver} improves in sector {sector}: {time}.'],
      false
    ],
    [
      'sectortime',
      'Sector times',
      'Every sector time, for the drivers you choose',
      ['driver', 'sector', 'time'],
      ['{driver}, sector {sector}: {time}.', 'Sector {sector} for {driver}: {time}.'],
      false
    ],
    [
      'sectorlap',
      'Sector times',
      'The three sector times, read after a lap',
      ['driver', 'sectors'],
      ['{driver}: {sectors}.', 'The sectors of {driver}: {sectors}.'],
      false
    ],
    [
      'sectorloss',
      'Sector times',
      'A driver is clearly slower than their own best in a sector',
      ['driver', 'sector', 'off'],
      ['{driver} loses {off} in sector {sector}.', '{off} slower in sector {sector}, {driver}.'],
      false
    ],
    [
      'ideallap',
      'Sector times',
      'The best sectors of a driver added up, when that total improves',
      ['driver', 'time'],
      ['The best sectors of {driver} make a {time}.', '{driver} can do a {time} with the best sectors in one lap.'],
      false
    ],
    [
      'welcome',
      'Start & session',
      'The race screen opens',
      ['track'],
      ['Welcome to {track}!', 'Hello, racers, and welcome to {track}!'],
      false
    ],
    [
      'firstleader',
      'Positions & battles',
      'The first lap is done',
      ['driver'],
      ['{driver} leads after the first lap!', '{driver} is the first leader of the race.'],
      true
    ],
    [
      'leadgap',
      'Positions & battles',
      'Every ten laps, or a number you choose',
      ['driver', 'other', 'gap'],
      ['{driver} leads {other} by {gap}.', '{gap} between {driver} and {other} at the front.'],
      true
    ],
    [
      'order',
      'Positions & battles',
      'Every so many laps: the first three',
      ['order'],
      ['The order: {order}.', 'The top three: {order}.'],
      false
    ],
    [
      'unlapped',
      'Positions & battles',
      'A lapped driver gets the lap back',
      ['driver'],
      ['{driver} is back on the lead lap.', '{driver} is on the same lap as the leader again.'],
      false
    ],
    [
      'carfinish',
      'Results & championship',
      'Every car that finishes, one by one',
      ['driver'],
      ['{driver} crosses the line.', '{driver} is at the finish.'],
      false
    ],
    [
      'margin',
      'Results & championship',
      'After the provisional winner: how far ahead',
      ['driver', 'gap'],
      ['The gap at the finish: {gap}.', '{driver} is ahead by {gap}.'],
      true
    ],
    [
      'heatoverall',
      'Progress & milestones',
      'The standings over all heats so far',
      ['driver', 'heat'],
      ['{driver} leads after heat {heat}.', 'After heat {heat}, {driver} is on top.'],
      true
    ],
    [
      'breaktime',
      'Progress & milestones',
      'During the break between two heats: at 1 minute and 30 seconds',
      ['left'],
      ['{left} until the next race.', 'The next race starts in {left}.'],
      true
    ],
    [
      'lanechoice',
      'Progress & milestones',
      'Before a final, when a driver has to choose a lane',
      ['driver'],
      ['{driver}, choose your lane.', 'Your turn to choose a lane, {driver}.'],
      true
    ],
    [
      'qualystart',
      'Qualifying & practice',
      'Start is pressed for qualifying',
      [],
      ['Drivers, get ready for qualifying.', 'Qualifying is about to start.'],
      true
    ],
    [
      'practicestart',
      'Qualifying & practice',
      'Start is pressed for practice',
      [],
      ['Drivers, get ready for practice.', 'Practice is about to start.'],
      true
    ],
    [
      'qualyfastest',
      'Qualifying & practice',
      'A new fastest driver in qualifying',
      ['driver', 'time'],
      ['{driver} goes fastest: {time}!', '{time} for {driver}. That is first place!'],
      true
    ],
    [
      'qualyup',
      'Qualifying & practice',
      'A driver moves up in qualifying',
      ['driver', 'position', 'time'],
      ['{driver} moves up to {position}: {time}.', '{time} for {driver}, good for {position} place.'],
      true
    ],
    [
      'qualytime',
      'Qualifying & practice',
      'The last minutes of qualifying',
      ['left', 'driver'],
      ['{left} left in qualifying. {driver} is fastest.', '{left} to go in qualifying.'],
      true
    ],
    [
      'forecast',
      'Weather Systems',
      'The Weather System shows that rain is coming',
      ['forecast'],
      ['Rain is expected in {forecast}.', 'Watch the sky: rain in {forecast}.'],
      true
    ],
    [
      'tyrehot',
      'Tyre Wear Systems',
      'Only when tyre temperature is on in the Tyre Wear System',
      ['driver'],
      ['{driver}, your tyres are too hot.', 'Tyres too hot, {driver}. Take it easy.'],
      true
    ],
    [
      'tyrecold',
      'Tyre Wear Systems',
      'Only when tyre temperature is on in the Tyre Wear System',
      ['driver'],
      ['{driver}, your tyres are still cold.', 'Cold tyres for {driver}.'],
      false
    ],
    [
      'swapopen',
      'Endurance & driver swaps',
      'The shortest stint is over',
      ['driver', 'team'],
      ['{team}, you may swap drivers now.', 'The driver swap is open for {team}.'],
      false
    ],
    [
      'rivalpassed',
      'Positions & battles',
      'A driver gets ahead of a virtual rival',
      ['driver', 'rival'],
      ['{driver} passes the virtual rival, {rival}!', '{driver} is ahead of {rival}!'],
      true
    ],
    [
      'rivalpasses',
      'Positions & battles',
      'A virtual rival gets ahead of a driver',
      ['driver', 'rival'],
      ['The virtual rival {rival} passes {driver}.', '{rival} is ahead of {driver} now.'],
      true
    ]
  ];
  // How soon a call is said: 1 right away, 2 must be heard, 3 news (every call that is not named here), 4 extra (the first to go when it gets busy)
  const RANKS: Record<number, string[]> = {
    1: [
      'prerace',
      'countdown5',
      'countdown4',
      'countdown3',
      'countdown2',
      'countdown1',
      'lightsout',
      'startaborted',
      'paused',
      'resumed',
      'timeup',
      'heatend',
      'finalend',
      'yellowflag',
      'safetyout',
      'safetyin',
      'redflag',
      'greenflag',
      'restart',
      'hardwarelost',
      'hardwareback',
      'finished',
      'qualyend',
      'practiceend',
      'qualystart',
      'practicestart'
    ],
    2: [
      'lastlap',
      'nextheat',
      'nextfinal',
      'lineup',
      'trackrecord',
      'servicecountdown',
      'serviceready',
      'serviceearly',
      'pitheld',
      'pitclear',
      'fuellow',
      'outoffuel',
      'fuelrange',
      'fuelfinish',
      'swapsoon',
      'swapdue',
      'swaplate',
      'swappenalty',
      'swapshort',
      'damagelevel',
      'damagecritical',
      'damagelate',
      'repairearly',
      'damageout',
      'damagedq',
      'failure',
      'failurecritical',
      'failurelate',
      'failureearly',
      'failureout',
      'failuredq',
      'weatherwet',
      'weathersummary',
      'weatherdue',
      'wrongtyres',
      'tyrepenalty',
      'tyreworn',
      'tyreearly',
      'tyreunavailable',
      'tyrefallback',
      'mandatorydue',
      'mandatorymissed',
      'penalty',
      'penaltyconsequence',
      'penaltyupgrade',
      'specialpenalty',
      'leftearly',
      'penaltytime',
      'disqualified',
      'yellowsoon',
      'yellowtarget',
      'yellowfast',
      'lanecall',
      'retired',
      'reinstated',
      'adjusted',
      'lapinvalid',
      'laprestored',
      'systemchanged',
      'nolap',
      'winner',
      'podium',
      'pole',
      'qualyplaces',
      'resultsfinal',
      'resultcorrected',
      'finalwinner',
      'champleader',
      'champwinner',
      'classwinner',
      'resourceblocked',
      'tokenwarning',
      'tokenout',
      'sectorall',
      'breaktime',
      'lanechoice',
      'qualytime',
      'tyrehot'
    ],
    4: [
      'closing',
      'battle',
      'lapped',
      'lastlapother',
      'racesummary',
      'personalbest',
      'firstlap',
      'nearrecord',
      'laptime',
      'refuelled',
      'servicestart',
      'fuelhalf',
      'damagehit',
      'weatherconditions',
      'tyrequeued',
      'pushstate',
      'savestate',
      'normalstate',
      'sectorpb',
      'sectortime',
      'sectorlap',
      'sectorloss',
      'ideallap',
      'leadgap',
      'order',
      'unlapped',
      'tyrecold'
    ]
  };
  const rankMap = new Map(Object.entries(RANKS).flatMap(([n, ids]) => ids.map(id => [id, Number(n)] as [string, number])));
  const rank = (id: string) => rankMap.get(id) || 3;
  // The ready-made sentences of before 2.13.0, and the calls that were off in a new set then: a saved set that still has them gets the new
  // sentences (sound.ts normalize), anything the user wrote or recorded stays
  const OLD_LINES: Record<string, string[]> = {
    prerace: ['Drivers, get ready. The race is about to start!'],
    lightsout: ['Go go go!', 'Lights out and away we go', 'Green light, race!'],
    newleader: ['{driver} takes the lead', '{driver} is the new leader', 'New leader: {driver}'],
    overtake: ['{driver} passes {other} for position {position}', '{driver} overtakes {other}'],
    lapstogo: ['{left} to go, {driver} leads', '{left} to go'],
    timetogo: ['{left} to go, {driver} leads', '{left} left'],
    distance: ['{percent} percent of the race done, {driver} leads', '{percent} percent distance, {left} to go'],
    lastlap: ['Last lap! {driver} leads', 'Final lap', 'Last lap, {driver} is in front'],
    lastlapother: ['{driver} starts the last lap', '{driver} is on the last lap'],
    nextheat: ['Next up: heat {heat} of {heats}', 'Heat {heat} is ready'],
    nextfinal: ['Next up: final {final}', 'Final {final} is ready'],
    lineup: ['{lineup}', 'On the grid: {lineup}'],
    heatend: ['Heat {heat} of {heats} is finished', 'End of heat {heat}'],
    finalend: ['Final {final} is finished', 'End of final {final}'],
    closing: ['{driver} is {gap} behind {other}', '{driver} is closing in on {other}'],
    battle: ['A battle for {position} place between {driver} and {other}', '{driver} is right behind {other}, who will give way?'],
    lapped: ['{driver} is lapped by {other}', '{driver} goes a lap down'],
    fastestlap: ['Fastest lap of the race for {driver}, {time}', '{driver} sets the fastest lap, {time}'],
    trackrecord: ['New track record! {driver}, {time}', 'Track record for {driver}, {time}'],
    personalbest: ['Personal best for {driver}, {time}', '{driver} improves their best lap, {time}'],
    firstlap: ['{driver} completes the first lap, {time}', 'First lap done for {driver}, {time}'],
    nearrecord: ['{driver} is {off} off the track record', 'Just {off} short of the record for {driver}'],
    pitin: ['{driver} is in the pits', '{driver} pits'],
    pitout: ['{driver} is back on track', '{driver} leaves the pits'],
    fuelhalf: ['{driver} is at half tank', '{driver} has half a tank left'],
    fuellow: ['{driver} is low on fuel', '{driver}, fuel is getting low'],
    outoffuel: ['{driver} is out of fuel', '{driver} has run dry'],
    refuelled: ['{driver} has refuelled, {refuelled} litres', '{driver} takes on {refuelled} litres'],
    bopon: ['Balance of Power for {driver}', '{driver} has Balance of Power'],
    bopoff: ['Balance of Power for {driver} removed!', '{driver}, Balance of Power removed'],
    swapsoon: ['{team}, a driver swap is coming up', '{team}, get ready to swap with {nextdriver}'],
    swapdue: ['{team} needs to swap positions! Box Box!', 'Box box, {team}! Time to change drivers', '{team}, swap drivers now'],
    swapdone: [
      '{driver} has come in, {nextdriver} takes over for {team}',
      '{nextdriver} steps in for {driver}',
      'New driver for {team}: {nextdriver} replaces {driver}'
    ],
    swaplate: ['{team} has not swapped yet! Come in now', '{team}, you must swap drivers'],
    swappenalty: ['Penalty for {team}, the swap was not made', '{team} is penalised for not swapping'],
    damagehit: ['{driver} has damage, {damage} points', '{driver} takes a hit'],
    damagelevel: ['{driver}, {level}! Pit {when}', '{driver} has {level}, come in {when} for {repair}'],
    damagecritical: ['{driver}, {level}! Come into the pits, your car is finished', '{driver}, the car is too damaged, box box'],
    damagelate: ['{driver}, come in for the repair now', '{driver} is late for the pits, {level}'],
    repairearly: ['{driver} left too early, the damage is not repaired', '{driver}, you left before the repair was done'],
    repaired: ['{driver} is repaired', '{driver}, damage repair complete'],
    damageout: ['{driver} is out with damage', '{driver} retires, the car is too damaged'],
    damagedq: ['{driver} is disqualified, the car is too damaged', 'Disqualified for damage: {driver}'],
    failure: ['{driver}, {failure}! Pit {when}', '{driver} has a problem: {failure}, come in {when} for {repair}'],
    failurecritical: ['{driver}, {failure}! Come into the pits, your car is finished', '{driver}, {failure}, box box'],
    failurelate: ['{driver}, come in now, {failure}', '{driver} is late for the pits, {failure}'],
    failureearly: ['{driver} left too early, the {failure} is not fixed', '{driver}, you left before the stop was done'],
    failurerepaired: ['{driver}, failure repair complete', '{driver}, the {failure} is cleared'],
    failureout: ['{driver} is out, {failure}', '{driver} retires with {failure}'],
    failuredq: ['{driver} is disqualified, {failure}', 'Disqualified for {failure}: {driver}'],
    weathercloudy: ['It is getting cloudy, rain is on its way', 'Clouds are building up'],
    weatherwet: ['It is raining. The track is wet', 'The rain has started'],
    weatherclearing: ['The rain has stopped, the track is drying', 'The skies are clearing'],
    weatherdry: ['The track is dry again', 'Dry weather, the track is dry again'],
    weatherconditions: [
      'Track temperature {tracktemp}, air temperature {airtemp}, wind {windspeed} from the {winddir}',
      'Conditions: track {tracktemp}, air {airtemp}, wind {windspeed}, {winddir}'
    ],
    tyrechange: ['{driver} is on {tyre} tyres', '{driver} changes to {tyre} tyres'],
    wrongtyres: ['{driver} is on the wrong tyres', '{driver} stays out on {tyre} tyres'],
    tyrepenalty: ['Penalty for {driver}, wrong tyres', '{driver} is penalised for the tyres'],
    tyrelevel: ['{driver}, tyres at {percent} percent', '{driver} has {left} of tyre left'],
    tyreworn: ["{driver}'s tyres are gone, box box", '{driver} has no tyres left'],
    tyrenew: ['{driver}, fresh {tyre} tyres fitted', '{driver} has new {tyre} tyres'],
    tyrelast: ['{driver} is on the last set of {tyre}', 'Last {tyre} set for {driver}'],
    tyrequeued: ['{driver}, {tyre} tyres for the next stop', '{tyre} tyres are waiting for {driver}'],
    tyreearly: ['{driver} left too early, still on the old tyres', '{driver} is out on worn tyres'],
    penalty: ['Penalty for {driver}', '{driver} gets a penalty'],
    specialpenalty: ['{driver}, {penalty}', '{penalty} for {driver}'],
    penaltyserved: ['{driver} has served the {penalty}', '{penalty} served by {driver}'],
    penaltyforgiven: ['The {penalty} for {driver} is forgiven', '{driver} is let off the {penalty}'],
    penaltytime: ['{added} added to the time of {driver}', '{driver} gets a time penalty of {added}'],
    disqualified: ['{driver} is disqualified', 'Disqualified: {driver}'],
    yellowflag: ['Yellow flag, take care', 'Yellow flag'],
    yellowsoon: ['Yellow flag soon', 'Careful, a yellow flag is coming'],
    yellowtarget: ['Target lap time is {target}', 'Yellow flags, target lap time is {target}'],
    yellowfast: ['{driver}, too fast under yellow', '{driver}, slow down, the yellow flag is up'],
    redflag: ['Red flag, the race is stopped', 'Red flag'],
    greenflag: ['Green flag, racing again', 'Back to green'],
    lanecall: ['{driver} calls for the marshal', 'Marshal call from lane {lane}'],
    nolap: ['No lap from {driver} for {seconds} seconds', 'Is {driver} stuck? Lane {lane}'],
    trackmatelost: ['Trackmate connection lost', 'Lost contact with the Trackmate'],
    trackmateback: ['Trackmate is back', 'Trackmate connected again'],
    finished: ['The race is finished', 'Chequered flag'],
    podium: ['{driver} finishes {position}', 'In {position} place, {driver}'],
    winner: ['{driver} leads the provisional results', 'Provisional first place for {driver}'],
    tokenwarning: ['Lane {lane}, your time is almost up', '{driver}, your time is almost up'],
    tokenout: ['Time is up on lane {lane}', '{driver}, your time is up. Please stop driving'],
    tokenadded: ['{added} added to lane {lane}', 'Lane {lane} has {added} more'],
    tokenfree: ['Lane {lane} is free', 'Lane {lane} is free for the next driver'],
    resourceblocked: ['{driver}, {resourcejob} is waiting. Not enough {resource} for {resourceowner}.'],
    servicestart: ['{driver}, service stop started. {servicetotal}.'],
    servicecountdown: ['{driver}, {serviceremaining} remaining.'],
    serviceready: ['{driver}, you may leave the pits.'],
    serviceearly: ['{driver} was released before the stop timer finished.'],
    pitheld: ['{driver}, hold in the pits. {releasecondition}.'],
    pitclear: ['{driver}, the Safety Car pit exit hold has lifted.'],
    fuelrange: ['{driver}, about {fuellaps} laps of fuel remaining.'],
    fuelfinish: ['{driver}, about {fuellaps} laps of fuel for {lapsremaining} laps remaining.'],
    penaltyconsequence: ['{driver}, {pointsadded} penalty points added, {pointstotal} in total. {consequence}.'],
    penaltyupgrade: ['{driver}, your unserved pit penalty is now {requiredstop}.'],
    safetyout: ['Safety Car deployed.'],
    safetyin: ['Safety Car in.'],
    redlap: ['{driver}, lap {lap} is excluded from best laps because of the red flag.'],
    restart: ['Prepare for the restart countdown.'],
    tyreunavailable: ['{driver}, {requestedtyre} tyres are unavailable.'],
    tyrefallback: ['{driver}, {tyre} tyres fitted instead of {requestedtyre}.'],
    mandatorydue: ['{driver}, {requirement}.'],
    mandatorymet: ['{driver}, mandatory stop requirements met.'],
    mandatorymissed: ['{driver}, mandatory stop requirements were not met. {consequence}.'],
    weatherdue: ['{driver}, change tyres within {deadline} laps.'],
    pushstate: ['{driver} is pushing.'],
    savestate: ['{driver} is saving.'],
    normalstate: ['{driver} is back to normal pace.'],
    systemchanged: ['{system} switched {enabled}.'],
    reinstated: ['{driver} is reinstated.'],
    lapinvalid: ['{driver}, lap {lap} is invalid.'],
    laprestored: ['{driver}, lap {lap} is valid again.'],
    resultsfinal: ['The results are now final.'],
    resultcorrected: ['The classification has changed during review.'],
    classleader: ['{driver} leads {classname}.'],
    classwinner: ['{driver} wins {classname}.'],
    finalwinner: ['The confirmed winner is {driver}.'],
    roundpoints: ['{driver}, {roundpoints} points this round. {championshippoints} championship points in total.'],
    champleader: ['{driver} leads the championship with {championshippoints} points.'],
    champwinner: ['{driver} wins the championship with {championshippoints} points.'],
    heatpoints: ['{driver}, {heatpoints} heat points.'],
    hardwarelost: ['{interface} connection lost. Timing is unavailable.'],
    hardwareback: ['{interface} connection restored.'],
    laptime: ['{driver}, lap {lap}, {time}.'],
    racesummary: ['{driver}, {lapscompleted} laps, in {position} place.'],
    weathersummary: ['Conditions: {weather}. Track {tracktemp}, air {airtemp}, wind {windspeed} from {winddir}.']
  };
  const OLD_OFF = [
    'lastlapother',
    'lineup',
    'closing',
    'battle',
    'lapped',
    'firstlap',
    'nearrecord',
    'fuelhalf',
    'refuelled',
    'swapsoon',
    'damagehit',
    'penaltyserved',
    'penaltyforgiven',
    'penaltytime',
    'lanecall',
    'nolap',
    'trackmatelost',
    'trackmateback',
    'tokenadded',
    'tokenfree',
    'resourceblocked',
    'servicestart',
    'servicecountdown',
    'serviceready',
    'serviceearly',
    'pitheld',
    'pitclear',
    'fuelrange',
    'fuelfinish',
    'penaltyconsequence',
    'penaltyupgrade',
    'safetyout',
    'safetyin',
    'redlap',
    'restart',
    'tyreunavailable',
    'tyrefallback',
    'mandatorydue',
    'mandatorymet',
    'mandatorymissed',
    'weatherdue',
    'pushstate',
    'savestate',
    'normalstate',
    'systemchanged',
    'reinstated',
    'lapinvalid',
    'laprestored',
    'resultsfinal',
    'resultcorrected',
    'classleader',
    'classwinner',
    'finalwinner',
    'roundpoints',
    'champleader',
    'champwinner',
    'heatpoints',
    'hardwarelost',
    'hardwareback',
    'laptime',
    'racesummary',
    'weathersummary'
  ];
  // The calls of 2.13.0 in a set that was saved before them: such a call is on when the call it belongs to is on in that set. true: it takes
  // the place of that call in a qualifying or a practice, so a sentence or recording of the user's own goes along
  const LIKE: Record<string, [string, boolean?]> = {
    startaborted: ['redflag'],
    paused: ['redflag'],
    resumed: ['greenflag'],
    timeup: ['lastlap'],
    swapshort: ['swaplate'],
    failurecleared: ['failurerepaired'],
    leftearly: ['specialpenalty'],
    callsolved: ['lanecall'],
    retired: ['disqualified'],
    adjusted: ['disqualified'],
    qualyend: ['finished', true],
    pole: ['winner', true],
    qualyplaces: ['podium', true],
    practiceend: ['finished', true],
    sectorbest: ['fastestlap'],
    sectorall: ['fastestlap'],
    sectorpb: ['personalbest'],
    sectortime: ['fastestlap'],
    sectorlap: ['fastestlap'],
    sectorloss: ['fastestlap'],
    ideallap: ['personalbest'],
    welcome: ['prerace'],
    firstleader: ['newleader'],
    leadgap: ['newleader'],
    order: ['newleader'],
    unlapped: ['lapped'],
    carfinish: ['finished'],
    margin: ['winner'],
    heatoverall: ['nextheat'],
    breaktime: ['nextheat'],
    lanechoice: ['nextfinal'],
    qualystart: ['prerace', true],
    practicestart: ['prerace', true],
    qualyfastest: ['fastestlap', true],
    qualyup: ['overtake', true],
    qualytime: ['timetogo', true],
    forecast: ['weatherwet'],
    tyrehot: ['tyreworn'],
    tyrecold: ['tyreworn'],
    swapopen: ['swapsoon'],
    rivalpassed: ['overtake'],
    rivalpasses: ['overtake']
  };
  const GROUPS = {
    Start: 'Start & session',
    Positions: 'Positions & battles',
    'Race progress': 'Progress & milestones',
    'Gaps and battles': 'Positions & battles',
    'Laps and records': 'Laps & records',
    'Pit and fuel': 'Fuel Systems',
    'Tyre wear': 'Tyre Wear Systems',
    Penalties: 'Penalty Systems',
    Flags: 'Flags & Safety Car',
    Safety: 'Timing hardware',
    Finish: 'Results & championship',
    Weather: 'Weather Systems',
    'Time tokens': 'Time Tokens',
    'Car Failures': 'Damage & failures',
    Damage: 'Damage & failures',
    Endurance: 'Endurance & driver swaps'
  };
  const TONES = {
    'Resource Systems': 'resources',
    'Fuel Systems': 'fuel',
    'Penalty Systems': 'penalty',
    'Flags & Safety Car': 'safetycar',
    'Tyre Wear Systems': 'tyrewear',
    'Weather Systems': 'weather',
    'Push & Save Systems': 'pushsave',
    'Damage & failures': 'damage',
    'Balance of Power': 'bop',
    'Time Tokens': 'tokens',
    'Endurance & driver swaps': 'endurance',
    'Pits & Service Stop': 'tokens'
  };
  const TITLES = {
    startaborted: 'Start aborted',
    paused: 'Race paused',
    resumed: 'Race resumed',
    timeup: 'Time is up',
    swapshort: 'Driving time too short',
    failurecleared: 'Failure taken away',
    leftearly: 'Left before the penalty was served',
    callsolved: 'Track call solved',
    retired: 'Driver retires',
    adjusted: 'Result adjusted',
    qualyend: 'Qualifying finished',
    pole: 'Fastest in qualifying',
    qualyplaces: 'Second and third in qualifying',
    practiceend: 'Practice finished',
    sectorbest: 'Fastest sector',
    sectorall: 'Fastest in every sector',
    sectorpb: 'Personal best sector',
    sectortime: 'Every sector time',
    sectorlap: 'Sectors of the last lap',
    sectorloss: 'Time lost in a sector',
    ideallap: 'Best possible lap',
    welcome: 'Welcome',
    firstleader: 'First leader',
    leadgap: 'Lead of the leader',
    order: 'Top three',
    unlapped: 'Back on the lead lap',
    carfinish: 'Driver finishes',
    margin: 'Winning margin',
    heatoverall: 'Leader over all heats',
    breaktime: 'Break almost over',
    lanechoice: 'Choose your lane',
    qualystart: 'Before qualifying',
    practicestart: 'Before practice',
    qualyfastest: 'New fastest in qualifying',
    qualyup: 'Place gained in qualifying',
    qualytime: 'Qualifying time remaining',
    forecast: 'Rain forecast',
    tyrehot: 'Tyres too hot',
    tyrecold: 'Tyres too cold',
    swapopen: 'Driver swap allowed',
    rivalpassed: 'Virtual rival passed',
    rivalpasses: 'Passed by a virtual rival',
    prerace: 'Before the start',
    lightsout: 'Lights out',
    newleader: 'New leader',
    overtake: 'Position gained',
    lapstogo: 'Laps remaining',
    timetogo: 'Minutes remaining',
    distance: 'Race milestones',
    lastlap: 'Leader’s last lap',
    lastlapother: 'Driver’s last lap',
    nextheat: 'Next heat',
    nextfinal: 'Next final',
    lineup: 'Next starting grid',
    heatend: 'Heat finished',
    finalend: 'Final finished',
    closing: 'Closing in',
    battle: 'Close battle',
    lapped: 'Lapped by the leader',
    fastestlap: 'Fastest lap',
    trackrecord: 'Track record',
    personalbest: 'Personal best',
    firstlap: 'First completed lap',
    nearrecord: 'Close to the track record',
    pitin: 'Pit entry',
    pitout: 'Pit exit',
    fuelhalf: 'Half a tank remaining',
    fuellow: 'Low fuel',
    outoffuel: 'Out of fuel',
    refuelled: 'Refuelling complete',
    bopon: 'Balance of Power applied',
    bopoff: 'Balance of Power removed',
    swapsoon: 'Driver swap approaching',
    swapdue: 'Driver swap due',
    swapdone: 'Driver swap complete',
    swaplate: 'Driver swap overdue',
    swappenalty: 'Driver swap penalty',
    damagehit: 'Damage received',
    damagelevel: 'Repair required',
    damagecritical: 'Critical damage',
    damagelate: 'Repair overdue',
    repairearly: 'Repair interrupted',
    repaired: 'Repair complete',
    damageout: 'Retired with damage',
    damagedq: 'Disqualified for damage',
    failure: 'Car failure',
    failurecritical: 'Critical failure',
    failurelate: 'Failure repair overdue',
    failureearly: 'Failure repair interrupted',
    failurerepaired: 'Failure repair complete',
    failureout: 'Retired with failure',
    failuredq: 'Disqualified for failure',
    weathercloudy: 'Cloudy conditions',
    weatherwet: 'Rain begins',
    weatherclearing: 'Track drying',
    weatherdry: 'Dry conditions',
    weatherconditions: 'Track conditions',
    tyrechange: 'Weather tyre fitted',
    wrongtyres: 'Wrong tyres overdue',
    tyrepenalty: 'Wrong-tyre penalty',
    tyrelevel: 'Tyre life warning',
    tyreworn: 'Tyres worn out',
    tyrenew: 'Tyre fitting complete',
    tyrelast: 'Last tyre set fitted',
    tyrequeued: 'Next tyres selected',
    tyreearly: 'Tyre change interrupted',
    penalty: 'Penalty points added',
    specialpenalty: 'Special penalty assigned',
    penaltyserved: 'Penalty served',
    penaltyforgiven: 'Penalty cancelled',
    penaltytime: 'Time penalty added',
    disqualified: 'Driver disqualified',
    yellowflag: 'Yellow flag',
    yellowsoon: 'Yellow flag approaching',
    yellowtarget: 'Yellow-flag target',
    yellowfast: 'Too fast under yellow',
    redflag: 'Red flag',
    greenflag: 'Green flag',
    lanecall: 'Driver track call',
    nolap: 'No lap detected',
    finished: 'Session finished',
    podium: 'Provisional podium',
    winner: 'Provisional winner',
    tokenwarning: 'Paid time running low',
    tokenout: 'Paid time expired',
    tokenadded: 'Paid time added',
    tokenfree: 'Lane available'
  };
  const VALUES = {
    resourcejob: ['Work blocked by exhausted supplies', 'Failure repair'],
    resource: ['Supplies needed for the blocked work', 'repair credits and replacement components'],
    resourceowner: ['Owner of the shared resource allocation', 'Club team'],
    classname: ['Racing class', 'GT3'],
    classposition: ['Position within class', 1],
    classpoints: ['Class heat points', 25],
    classgap: ['Gap to class leader', '0.5 seconds'],
    race: ['Race setup name', 'Saturday club night'],
    session: ['Session type', 'race'],
    elapsed: ['Elapsed race time', '5 minutes'],
    remaining: ['Time remaining in a timed session', '2 minutes'],
    lapscompleted: ['Classified laps completed', 12],
    lapsremaining: ['Laps remaining to this car’s limit', 8],
    validlaps: ['Valid non-pit laps available for statistics', 10],
    lastlap: ['Last completed lap time', '7.512'],
    averagelap: ['Average of valid non-pit laps', '7.610'],
    medianlap: ['Median of valid non-pit laps', '7.600'],
    benchmark: ['Configured Push & Save benchmark', '7.600'],
    gapleader: ['Time gap to leader; leader says leader', '0.8 seconds'],
    gapbehind: ['Time gap to following car', '1.2 seconds'],
    fuelpercent: ['Fuel remaining as percentage of this car’s tank', 25],
    fuellaps: ['Estimated laps of fuel, based on recent clean laps', '3.2'],
    tyrelife: ['Tyre life remaining, percent', 42],
    tyrelaps: ['Estimated tyre life in laps', '14.2'],
    tyresets: ['Unused sets of current compound', 2],
    pace: ['Current Push / Normal / Save state', 'Push'],
    pacedelta: ['Pace change against benchmark, percent', '-3.0'],
    fuelmultiplier: ['Current Push & Save fuel multiplier', '1.22'],
    tyremultiplier: ['Current Push & Save tyre multiplier', '1.35'],
    servicetotal: ['Fixed service duration plus additive pit penalties', '35 seconds'],
    serviceremaining: ['Remaining service and penalty time', '12 seconds'],
    penaltyremaining: ['Remaining pit penalty time', '5 seconds'],
    pitstopnumber: ['Current or most recent pit stop number', 2],
    releasecondition: ['Reason pit release is held', 'Safety Car pit exit hold'],
    pointsadded: ['Penalty points added by this event', 1],
    pointstotal: ['Current penalty point total', 3],
    penaltytime: ['Total time consequence from penalty points', '5 seconds'],
    penaltylaps: ['Total lap deduction from penalty points', 1],
    requiredstop: ['Required unserved pit penalty', '10 seconds'],
    consequence: ['Actual consequence of this decision', 'A stop of 10 seconds'],
    reason: ['Why the penalty was given, or why a lap does not count', 'going too fast under yellow'],
    sector: ['Number of the sector', 2],
    sectors: ['The three sector times of the last lap', '1.62, 1.71 and 1.79'],
    order: ['The first three of the race', 'Alex, Sam and Kim'],
    rival: ['Name of the virtual rival', 'Ghost'],
    forecast: ['How long until the rain comes', '3 laps'],
    requestedtyre: ['Requested compound, including custom names', 'Hard'],
    stopsremaining: ['Mandatory stops still required', 1],
    requirement: ['Outstanding mandatory stop or compound requirement', '1 mandatory stop still required'],
    deadline: ['Laps remaining until tyre-change deadline', 2],
    round: ['Championship round number', 2],
    roundpoints: ['Points earned in this championship round', 25],
    championshippoints: ['Championship points after this round', 43],
    championshipposition: ['Position in the championship', 'first'],
    heatpoints: ['Points awarded for the finalised heat', 10],
    interface: ['Selected timing interface', 'Parallel Port'],
    system: ['Race System changed', 'Fuel System'],
    enabled: ['Whether the system was enabled or disabled', 'off']
  };
  const GLOBAL = ['track', 'record', 'race', 'session', 'heat', 'heats', 'final', 'elapsed', 'remaining', 'round'];
  const DRIVER = [
    'classname',
    'classposition',
    'classpoints',
    'classgap',
    'driver',
    'name',
    'nickname',
    'callsign',
    'team',
    'car',
    'best',
    'lane',
    'points',
    'fuel',
    'gapahead',
    'position',
    'lapscompleted',
    'lapsremaining',
    'validlaps',
    'lastlap',
    'averagelap',
    'medianlap',
    'benchmark',
    'gapleader',
    'gapbehind',
    'fuelpercent',
    'fuellaps',
    'tyrelife',
    'tyrelaps',
    'tyresets',
    'pace',
    'pacedelta',
    'fuelmultiplier',
    'tyremultiplier',
    'servicetotal',
    'serviceremaining',
    'penaltyremaining',
    'pitstopnumber',
    'releasecondition',
    'pointstotal'
  ];
  const tokenVars = ['driver', 'name', 'nickname', 'callsign', 'team', 'car', 'best', 'lane'];
  const variablesFor = (c: SF.AnnouncerCall | null | undefined) => [
    ...new Set([
      ...(c?.vars || []),
      ...GLOBAL,
      ...(c?.vars?.includes('driver') ? (c.group === 'Time tokens' || c.tokens ? tokenVars : DRIVER) : [])
    ])
  ];
  const inspect = (
    text: string | null | undefined,
    c: SF.AnnouncerCall | null | undefined,
    vars: Record<string, unknown> | null | undefined
  ) => {
    const keys = [...new Set([...String(text || '').matchAll(/\{(\w+)\}/g)].map(m => m[1]))],
      allowed = variablesFor(c);
    return {
      unknown: keys.filter(k => !allowed.includes(k)),
      missing: keys.filter(
        k => allowed.includes(k) && vars && (vars[k] == null || (vars[k] === '' && !['heat', 'final', 'team'].includes(k)))
      )
    };
  };
  const category = (c: SF.AnnouncerCall) =>
    ['pitin', 'pitout', 'refuelled'].includes(c.id)
      ? 'Pits & Service Stop'
      : c.id === 'lanecall'
        ? 'Race control'
        : (GROUPS as Record<string, string>)[c.group] || c.group || c.section!;
  const title = (c: SF.AnnouncerCall) =>
    (TITLES as Record<string, string>)[c.id] || (c.id.startsWith('countdown') ? 'Start light ' + (6 - Number(c.id.slice(-1))) : c.label);
  function extend(calls: SF.AnnouncerCall[], vars: Record<string, unknown>, sample: Record<string, unknown>) {
    calls.find(c => c.id === 'penalty')!.vars!.push('pointsadded', 'pointstotal', 'penaltytime', 'penaltylaps', 'reason');
    definitions.forEach(([id, group, label, v, lines, isOn]) =>
      calls.push({ id, group, label, vars: v, lines, defaultOn: isOn, ...(LIKE[id] ? { added: true } : {}) })
    ); // (added: the calls of 2.13.0, the filter New of the audio editor)
    Object.entries(VALUES).forEach(([k, [description, value]]) => {
      vars[k] = description;
      sample[k] = value;
    });
  }
  const on = (s: SF.AudioCallOptions | null | undefined, id: string) => !!(s?.calls?.[id] && s.calls[id].on !== false);
  const number = (n: any) => (Number.isFinite(n) ? Math.round(n * 10) / 10 : ''); // any: a figure that may be missing: Number.isFinite checks it before the arithmetic
  function raceValues(e: SF.Race, o: SF.AudioCallOptions = {}, ctx: SF.AudioValuesContext = {}) {
    const at = Number.isFinite(ctx.now) ? ctx.now : (e.endAt ?? e.pausedAt ?? e.t0),
      spent = at != null && e.elapsed ? e.elapsed(at) : null;
    return {
      race: o.raceName || '',
      session: o.sessionType || e.type || '',
      track: o.trackName || '',
      round: o.round ?? '',
      elapsed: span(spent),
      remaining: span(e.cfg?.duration > 0 ? Math.max(0, e.cfg.duration * 60000 - (spent || 0)) : null)
    };
  }
  const span = (ms: any) =>
    // any: a time that may be missing: Number.isFinite checks it before the comparison
    !Number.isFinite(ms) || ms < 0 ? '' : ms === 0 ? '0 seconds' : root.Announcer.speakSpan(ms) || 'less than a second';
  function driverValues(e: any, c: SF.Car, o: SF.AudioCallOptions = {}, ctx: SF.AudioValuesContext = {}) {
    // any: the race (SF.RaceScreenEngine), which does not have systemOn and has fuelOf, pitHoldOf(...).remaining and psInfo(...).ref as unknown
    const A = root.Announcer,
      E = typeof module !== 'undefined' ? require!('./engine.js') : root.RaceEngine,
      i = e.cars.indexOf(c),
      at = ctx.now ?? e.endAt ?? e.pausedAt ?? e.t0 ?? 0;
    const rows = ctx.audioRows || (e.standings ? e.standings() : []),
      pos = rows.findIndex((r: SF.RaceStanding) => r.car === c),
      g = (ctx.audioGaps || (e.gapInfo ? e.gapInfo() : []))[i] || {},
      next = rows[pos + 1]?.car,
      nextGap = next ? (ctx.audioGaps || e.gapInfo())[e.cars.indexOf(next)] : null;
    const laps = E.averageLaps(c),
      sorted = laps.slice().sort((a: number, b: number) => a - b),
      mid = Math.floor(sorted.length / 2),
      time = (ms?: unknown) => (Number.isFinite(ms) ? A.speakTime(ms, o.spokenDecimals) : '');
    const active = (k: string) => !e.systemOn || e.systemOn(k),
      fuel = active('fuel') && e.fuel?.on ? (e.fuelOf ? e.fuelOf(i, at) : c.fuel) : null,
      tank = e.tankOf ? e.tankOf(i) : e.fuel?.tank;
    const samples = (c.fuelSamples || [])
      .filter(
        x =>
          x &&
          x.used > 0 &&
          x.lap < c.laps.length &&
          !c.invalid?.includes(x.lap) &&
          !c.removed?.includes(x.lap) &&
          !c.bad?.[x.lap] &&
          !c.pitLaps?.includes(x.lap)
      )
      .slice(-Math.round(numeric(o.fuelSamples, 5, 3, 20)));
    const range = samples.length >= 3 && fuel != null ? fuel / (samples.reduce((n: number, x) => n + x.used, 0) / samples.length) : null,
      ps = active('pushsave') && e.psInfo ? e.psInfo(c) : null;
    const hold = e.pitHoldOf ? e.pitHoldOf(i, at) : null,
      pen = (c.pending || []).reduce((n: number, p) => n + (p.kind === 'stopgo' ? p.seconds * 1000 : 0), 0),
      total = e.pitControl && c.pitHold ? e.pitControl.seconds * 1000 + (c.pitHold.extraMs || 0) : null;
    const limit = e.limitOf ? e.limitOf(c) : o.lapLimit,
      done = e.lapsOf ? e.lapsOf(c) : c.laps.length,
      tyres = active('tyrewear') && e.tyrewear,
      W = typeof module !== 'undefined' ? require!('./tyrewear.js') : root.TyreWear;
    const tl = tyres ? W.left(e.tyrewear, c.tyre, e.wxState || 'dry', c.twLife, e.tyrewear.laneLen?.[c.lane] || 0) : null;
    const sets = e.twOf ? e.twOf(i, at)?.sets : null;
    const cr = e.classStandings?.().find((x: SF.RaceClassStanding) => x.car === c),
      M = typeof module !== 'undefined' ? require!('./multiclass.js') : root.MultiClass;
    return {
      classname: cr?.className || '',
      classposition: cr?.classPos ?? '',
      classpoints: cr?.classPoints ?? '',
      classgap: cr ? M.gapText(cr.classGap) : '',
      position: pos >= 0 ? A.ordinal(pos + 1) : '',
      lapscompleted: done,
      lapsremaining: limit > 0 ? (c.done && e.leadInMs != null ? 0 : Math.max(0, limit - done)) : '',
      validlaps: laps.length,
      lastlap: time(c.laps.at(-1)),
      averagelap: time(laps.length ? laps.reduce((a: number, b: number) => a + b, 0) / laps.length : null),
      medianlap: time(sorted.length ? (sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2) : null),
      benchmark: time(ps?.ref > 0 ? ps.ref : null),
      gapleader: pos === 0 ? 'leader' : Number.isFinite(g.lead) ? A.speakGap(g.lead) : '',
      gapbehind: Number.isFinite(nextGap?.ahead) ? A.speakGap(nextGap.ahead) : '',
      fuelpercent: fuel != null && tank > 0 ? number((fuel / tank) * 100) : '',
      fuellaps: range != null ? number(range) : '',
      tyrelife: tyres ? number(c.twLife) : '',
      tyrelaps: number(tl?.laps),
      tyresets: sets?.[c.tyre] ?? '',
      pace: ps ? ({ push: 'Push', save: 'Save', normal: 'Normal' } as Record<string, string>)[ps.kind] || 'Normal' : '',
      pacedelta: number(ps?.p),
      fuelmultiplier: ps?.fuel ?? '',
      tyremultiplier: ps?.tyres ?? '',
      servicetotal: span(total),
      serviceremaining: span(hold?.remaining),
      penaltyremaining: span(hold ? Math.min(c.pitHold?.extraMs || 0, hold.remaining) : pen),
      pitstopnumber: (c.pits || []).length + (c.pit ? 1 : 0),
      releasecondition: hold?.text || '',
      pointstotal: c.points || 0
    };
  }
  function monitor(options: SF.AudioCallOptions = {}) {
    const cfg: Record<string, any> = { ...options, ...cleanSettings(options) }, // any: the options, with the numeric settings cleaned over them (each read by name)
      enabled = (id: string) => on(options, id) || (options.ambient || []).includes(id);
    let cursor: any = null, // any: an index into the race's events, or null before the first look (the race is any here, so a number | null loses its narrowing)
      phase: string | null = null,
      flag = '',
      timeUp: boolean | null = null,
      breakLeft = 0,
      picker = '',
      rivalLaps = -1,
      hardware: { id: string; connected: boolean; name?: string } | null = null,
      classification: string | null = null;
    if (!definitions.some(([id]) => enabled(id))) return () => {};
    const memory = new Map(),
      sectorsNow = sectorWatch(cfg, enabled);
    return function (
      e: any, // any: the race (SF.RaceScreenEngine), which does not have systemOn, multiclass or its events' resource fields, and has pitHoldOf as unknown
      ctx: SF.AnnouncerContext,
      ev: (id: string, v: Record<string, unknown>) => void,
      who: (c: SF.Car) => ReturnType<typeof driverValues>
    ) {
      const live = ['running', 'paused'].includes(ctx.phase),
        running = ctx.phase === 'running',
        review = ctx.phase === 'review';
      const emit = (id: string, v: Record<string, unknown>) => {
        if (enabled(id)) ev(id, v);
      };
      if (running && e.multiclass?.announcements && e.classStandings) {
        for (const x of e.classStandings().filter((x: SF.RaceClassStanding) => x.classPos === 1 && x.car.laps.length)) {
          const key = 'class:' + x.raceClass,
            old = memory.get(key),
            id = x.car.asTeam ? x.car.teamId : x.car.driverId || x.car.lane;
          if (old !== id) {
            memory.set(key, id);
            emit('classleader', { ...who(x.car), classname: x.className, classposition: 1 });
          }
        }
      }
      const was = phase;
      phase = ctx.phase;
      if (was === null && phase === 'ready') emit('welcome', {});
      if (was === 'countdown' && ['ready', 'between', 'paused'].includes(phase)) emit('startaborted', {});
      if (was === 'running' && phase === 'paused' && e.flag !== 'red' && ctx.hardware?.connected !== false) emit('paused', {});
      if (was === 'paused' && running && flag !== 'red') emit('resumed', {});
      flag = e.flag || '';
      if (running && e.timeUp && timeUp === false && e.status !== 'finished') emit('timeup', {});
      timeUp = !!e.timeUp;
      // between two heats: who leads over all heats, how long the break still is, and who has to choose a lane
      const h = ctx.heat;
      if (phase === 'between' && h) {
        if (was !== 'between' && was !== 'countdown' && h.leader) emit('heatoverall', { ...h.leader });
        const left = h.breakLeft || 0;
        const hit = [30, 60].find(n => breakLeft > n && left <= n && left > 0);
        if (hit) emit('breaktime', { left: span(hit * 1000) });
        breakLeft = left;
        if (h.picker && h.picker.id !== picker) emit('lanechoice', { ...h.picker.words });
        picker = h.picker?.id || '';
      } else breakLeft = 0;
      if (ctx.hardware) {
        const hw = ctx.hardware;
        if (
          hardware &&
          hardware.id === hw.id &&
          hardware.connected !== hw.connected &&
          (live || phase === 'countdown' || was === 'countdown')
        ) {
          emit(hw.connected ? 'hardwareback' : 'hardwarelost', { interface: hw.name });
        }
        hardware = { ...hw };
      }
      if (cursor == null) cursor = e.events.length;
      for (; cursor < e.events.length; cursor++) {
        const x = e.events[cursor],
          c = e.cars[x.car];
        if (!live && !review && !['finished', 'between'].includes(ctx.phase)) continue;
        if (x.type === 'systemtoggle') {
          emit('systemchanged', {
            system:
              (
                {
                  fuel: 'Fuel System',
                  penalty: 'Penalty System',
                  safetycar: 'Safety Car System',
                  tyrewear: 'Tyre Wear System',
                  weather: 'Weather System',
                  pushsave: 'Push and Save System',
                  damage: 'Damage System',
                  bop: 'Balance of Power'
                } as Record<string, string>
              )[x.system] || x.system,
            enabled: x.enabled ? 'on' : 'off'
          });
          continue;
        }
        if (x.type === 'safetycar') {
          if (x.out || (!e.flag && e.status !== 'finished')) emit(x.out ? 'safetyout' : 'safetyin', {}); // (a red flag and the finish also end the Safety Car: that is no "racing again")
          continue;
        }
        if (!c) continue;
        const v = () => who(c);
        if (x.type === 'resourceblocked')
          emit('resourceblocked', {
            ...v(),
            resourcejob: x.job === 'damage' ? 'Damage repair' : x.job === 'failure' ? 'Failure repair' : 'Tyre change',
            resource: (x.missing || [])
              .map((k: string) =>
                k === 'repair' ? 'repair credits' : k === 'component' ? 'replacement components' : tyreName(e, k.slice(5)) + ' tyre sets'
              )
              .join(' and '),
            resourceowner: x.owner || c.driverName
          });
        if (x.type === 'redlap') emit('redlap', { ...v(), lap: x.lap, reason: 'red flag' });
        if (x.type === 'reinstated') emit('reinstated', v());
        if (
          x.type === 'retired' &&
          !e.events.some(
            (y: SF.RaceEvent) => y.car === x.car && y.t === x.t && ['outoffuel', 'damageout', 'failureout', 'disqualified'].includes(y.type)
          )
        )
          emit('retired', v()); // (the call of what put it out says it, when there is one)
        if (x.type === 'callend' && x.how !== 'red') emit('callsolved', v());
        if (x.type === 'adjusted') emit('adjusted', v());
        if (x.type === 'leftearly') emit('leftearly', { ...v(), penalty: String(x.name || 'penalty').toLowerCase() });
        if (x.type === 'failurecleared' && !x.out) emit('failurecleared', { ...v(), failure: x.name || '' });
        if (x.type === 'swapshort' && !x.quiet)
          emit('swapshort', { ...v(), ...(x.driverName ? { driver: x.driverName, name: x.driverName } : {}) });
        if (x.type === 'pitstart' && e.pitControl?.mode !== 'follow' && e.pitControl) emit('servicestart', v());
        if (x.type === 'pitrelease' && x.early) emit('serviceearly', v());
        if (x.type === 'pitrelease' && x.by === 'timer') emit('serviceready', v());
        if (x.type === 'tyrenone') emit('tyreunavailable', { ...v(), requestedtyre: tyreName(e, x.asked || x.tyre) });
        if (x.type === 'tyrefresh' && x.asked && x.asked !== x.tyre)
          emit('tyrefallback', { ...v(), requestedtyre: tyreName(e, x.asked), tyre: tyreName(e, x.tyre) });
        if (x.type === 'mandatory' && !x.ok)
          emit('mandatorymissed', {
            ...v(),
            consequence: x.ms
              ? span(x.ms) + ' added'
              : x.points
                ? x.points + ' penalty points'
                : x.how === 'dq'
                  ? 'Disqualified'
                  : 'No penalty'
          });
      }
      sectorsNow(e, ctx, emit, who);
      if (phase === 'running' && enabled('forecast') && e.weather) {
        const W = typeof module !== 'undefined' ? require!('./weather.js') : root.Wx,
          next = W.outlook(e, ctx.now ?? e.t0)?.next,
          laps = e.wxPlan?.unit === 'laps',
          key = 'rain:' + (e.wxStage || 0);
        if (next?.state === 'wet' && next.left > 0 && next.left <= (laps ? 3 : 120000) && !memory.get(key)) {
          memory.set(key, true);
          const n = Math.max(1, Math.round(next.left));
          emit('forecast', { forecast: laps ? `${n} lap${n === 1 ? '' : 's'}` : span(Math.max(1000, next.left)) });
        }
      }
      // the virtual rivals: who is in front of whom, looked at when somebody completes a lap
      if (
        running &&
        e.rivals?.length &&
        e.displayStandings &&
        ['race', 'timed'].includes(e.type) &&
        (enabled('rivalpassed') || enabled('rivalpasses'))
      ) {
        const laps = [...e.cars, ...e.rivals].reduce((n: number, c: SF.Car) => n + c.laps.length, 0);
        if (laps !== rivalLaps) {
          rivalLaps = laps;
          const order = e.displayStandings().map((r: SF.RaceStanding) => r.car);
          let said = false;
          e.cars.forEach((c: SF.Car, i: number) => {
            if (!c.laps.length || c.dq || c.retired || c.done) return;
            e.rivals.forEach((r: SF.Car, k: number) => {
              if (!r.laps.length || order.indexOf(r) < 0) return;
              const key = `rival:${i}:${k}`,
                ahead = order.indexOf(c) < order.indexOf(r),
                before = memory.get(key);
              memory.set(key, ahead);
              if (before === undefined || before === ahead || said) return;
              said = true;
              emit(ahead ? 'rivalpassed' : 'rivalpasses', { ...who(c), rival: r.driverName || 'virtual rival' });
            });
          });
        }
      }
      if (enabled('resultcorrected')) {
        const sign = e
          .standings()
          .map((r: SF.RaceStanding) => [
            r.car.driverId,
            r.pos,
            r.car.dq,
            e.lapsOf ? e.lapsOf(r.car) : r.car.laps.length,
            r.car.total,
            r.car.extraMs,
            r.car.points
          ]);
        const key = JSON.stringify(sign);
        // (only a change made in the review: the finish itself settles the last times and places)
        if (review && was === phase && classification !== null && key !== classification) emit('resultcorrected', {});
        classification = key;
      }
      e.cars.forEach((c: SF.Car, i: number) => {
        let m = memory.get(c);
        if (!m) {
          m = {
            laps: c.laps.length,
            invalid: new Set(c.invalid || []),
            pit: null,
            ready: false,
            held: false,
            low: false,
            done: !!c.done,
            short: false,
            pace: null,
            paceCount: 0,
            saidPace: 'normal',
            mandatory: null,
            weather: null,
            automatic: 0,
            summaryAt: e.elapsed?.(ctx.now ?? e.t0) || 0
          };
          memory.set(c, m);
        }
        const v = () => who(c),
          invalid = new Set<number>(c.invalid || []);
        if (live || review) {
          invalid.forEach(n => {
            if (!m.invalid.has(n) && !(c.redLaps || []).includes(n)) emit('lapinvalid', { ...v(), lap: n + 1 });
          });
          m.invalid.forEach((n: number) => {
            if (!invalid.has(n)) emit('laprestored', { ...v(), lap: n + 1 });
          });
        }
        m.invalid = invalid;
        const automatic = (c.pending || []).filter(p => p.ladderTier).reduce((n: number, p) => n + (p.seconds || 0), 0);
        if (live && m.automatic > 0 && automatic > m.automatic) emit('penaltyupgrade', { ...v(), requiredstop: span(automatic * 1000) });
        m.automatic = automatic;
        if (c.done && !c.retired && !c.dq && c.laps.length > m.laps) {
          const n = c.laps.length - 1;
          if (c.laps.length % cfg.summaryEvery === 0 && !c.bad?.[n] && !c.invalid?.includes(n) && !c.removed?.includes(n))
            emit('laptime', { ...v(), time: root.Announcer.speakTime(c.laps[n], cfg.spokenDecimals), lap: n + 1, _time: c.laps[n] });
          m.laps = c.laps.length;
        }
        if (c.done && !m.done && (live || review) && !c.retired && !c.dq && c.laps.length && ['race', 'timed'].includes(e.type))
          emit('carfinish', v());
        m.done = !!c.done;
        if (!running || c.done || c.retired || c.dq) return;
        if ((enabled('tyrehot') || enabled('tyrecold')) && e.temperatureOf && (!e.systemOn || e.systemOn('tyrewear'))) {
          const state = e.temperatureOf(i, ctx.now)?.state;
          if (state === 'hot' && m.temp !== 'hot') emit('tyrehot', v());
          if (state === 'cold' && !m.cold && c.laps.length) {
            m.cold = true;
            emit('tyrecold', v());
          }
          if (state === 'working') m.cold = false;
          m.temp = state;
        }
        if (enabled('swapopen') && e.endurance?.stintMin > 0 && e.enLook) {
          const l = e.enLook(i, ctx.now);
          if (l && m.swap === false && l.allowed && !l.due) emit('swapopen', v());
          m.swap = !!l?.allowed;
        }
        const h = e.pitHoldOf?.(i, ctx.now),
          hold = c.pitHold;
        if (c.pit) {
          if (m.pit !== c.pit.start) {
            m.pit = c.pit.start;
            m.counts = new Set();
            m.ready = false;
            m.held = false;
          }
          const exitHeld = !!h?.randomHold || !!(c.rndPitExit && e.pitExitHeld?.());
          if (exitHeld && !m.held) emit('pitheld', { ...v(), releasecondition: 'Safety Car pit exit hold' });
          if (!exitHeld && m.held) emit('pitclear', v());
          m.held = exitHeld;
        } else {
          m.pit = null;
          m.ready = false;
          m.held = false;
        }
        if (hold) {
          const ready = !h?.randomHold && h?.mode === 'driver' && h.covered === true && hold.returned;
          if (ready && !m.ready) emit('serviceready', v());
          m.ready = !!ready;
          const counts = String(options.serviceCountdown ?? '10,5')
              .split(/[,;\s]+/)
              .map(Number)
              .filter(n => n > 0 && n <= 300)
              .sort((a, b) => a - b),
            hit = counts.filter(n => h?.remaining > 0 && h.remaining <= n * 1000 && !m.counts.has(n));
          if (hit.length && !h.randomHold) {
            hit.forEach(n => m.counts.add(n));
            emit('servicecountdown', { ...v(), serviceremaining: span(h.remaining) });
          }
        } else {
          m.ready = false;
        }
        const mand = e.mandOf?.(i);
        if (mand) {
          const ok = mand.ok ?? mand.met;
          if (m.mandatory === false && ok === true) emit('mandatorymet', v());
          m.mandatory = ok;
        }
        const due = c.wxDue;
        if (due && JSON.stringify(due) !== m.weather) {
          emit('weatherdue', {
            ...v(),
            tyre: tyreName(e, c.tyre),
            deadline: Math.max(0, (due.lap ?? (due as { at?: number }).at ?? c.laps.length) - c.laps.length)
          });
        }
        m.weather = JSON.stringify(due);
        const changed = c.laps.length > m.laps;
        if (changed) {
          const n = c.laps.length - 1,
            valid = !c.bad?.[n] && !c.invalid?.includes(n) && !c.removed?.includes(n),
            stats = v();
          if (valid) {
            if (c.laps.length % cfg.summaryEvery === 0)
              emit('laptime', { ...stats, time: root.Announcer.speakTime(c.laps[n], cfg.spokenDecimals), lap: n + 1, _time: c.laps[n] });
            if (stats.fuellaps !== '') {
              const low = stats.fuellaps <= cfg.fuelRange;
              if (low && !m.low) emit('fuelrange', stats);
              m.low = low;
              const short = stats.lapsremaining !== '' && stats.fuellaps < stats.lapsremaining;
              if (short && !m.short) emit('fuelfinish', stats);
              m.short = short;
            }
            const ps = e.psInfo?.(c);
            if (ps && (!e.systemOn || e.systemOn('pushsave')) && ps.p != null) {
              const k = Math.abs(ps.p) <= cfg.paceHysteresis ? 'normal' : ps.kind;
              if (m.pace === k) m.paceCount++;
              else {
                m.pace = k;
                m.paceCount = 1;
              }
              if (k !== m.saidPace && m.paceCount >= cfg.paceLaps) {
                emit(k === 'push' ? 'pushstate' : k === 'save' ? 'savestate' : 'normalstate', {
                  ...stats,
                  pace: ({ push: 'Push', save: 'Save', normal: 'Normal' } as Record<string, string>)[k]
                });
                m.saidPace = k;
              }
            }
          }
          if (options.summaryMode !== 'time' && c.laps.length % cfg.summaryEvery === 0) {
            emit('racesummary', stats);
            if (mand && !m.mandatory) {
              const left = Math.max(0, (mand.need ?? 0) - (c.twStops || 0));
              emit('mandatorydue', {
                ...stats,
                stopsremaining: left,
                requirement:
                  [
                    left ? left + ' mandatory stop' + (left === 1 ? '' : 's') + ' still required' : '',
                    mand.tyresOk === false ? 'use the required tyre compounds' : ''
                  ]
                    .filter(Boolean)
                    .join('; ') || 'mandatory requirements still outstanding'
              });
            }
          }
        }
        if (options.summaryMode === 'time' && e.elapsed && ctx.now != null) {
          const t = e.elapsed(ctx.now);
          if (t - m.summaryAt >= cfg.summarySeconds * 1000) {
            m.summaryAt = t;
            emit('racesummary', v());
          }
        }
        m.laps = c.laps.length;
      });
    };
  }
  // why a penalty was given, in words that fit after "Penalty for Alex:" and after "a penalty for" (empty when the Race Director gave it)
  const REASONS: Record<string, string> = {
    tyres: 'the wrong tyres',
    swap: 'the driver swap',
    swaplate: 'a late driver swap',
    damagelate: 'a late repair',
    failurelate: 'a late repair',
    mandatory: 'a missed mandatory stop',
    damage: 'an unfinished repair',
    failure: 'an unfinished repair',
    'existing-penalty': 'leaving the pits too early',
    special: 'breaking the rules'
  };
  // e: the penalty event; events: the race's events (the one that caused it was logged just before it, for the same car at the same moment)
  function reasonOf(e: SF.RaceEvent, events: SF.RaceEvent[]) {
    if (e.why) return REASONS[e.why as string] || String(e.why);
    const same = (type: string) => events.some(x => x.type === type && x.car === e.car && x.t === e.t);
    return same('yellowfast') ? 'going too fast under yellow' : same('outoffuel') ? 'running out of fuel' : '';
  }
  // Sector times (sectors.ts). A sector counts as the fastest against the laps that are finished and the sectors of the laps being driven; the
  // calls start when everybody who is driving has done two laps, or every sector of the first laps would be one.
  function sectorWatch(cfg: Record<string, any>, enabled: (id: string) => boolean) {
    // any: the settings of the set, each read by name
    const wanted = ['sectorbest', 'sectorall', 'sectorpb', 'sectortime', 'sectorlap', 'sectorloss', 'ideallap'].some(enabled),
      seen = new Map<
        SF.Car,
        { start: number | null; live: (number | null)[]; laps: number; own: (number | null)[]; ideal: number | null }
      >();
    let all: (number | null)[] | null = null;
    return (
      e: any, // any: the race (SF.Race), whose cars have the sector fields
      ctx: SF.AnnouncerContext,
      emit: (id: string, v: Record<string, unknown>) => void,
      who: (c: SF.Car) => ReturnType<typeof driverValues>
    ) => {
      if (!wanted || !e.cars.some((c: SF.Car) => c.sectorRun || c.sectors)) return;
      const T = typeof module !== 'undefined' ? require!('./sectors.js') : root.SectorTimes,
        say = (ms: number) => root.Announcer.speakTime(ms, cfg.spokenDecimals),
        sum = (own: (number | null)[]) => (own.every(x => x != null) ? own.reduce((n: number, x) => n + x!, 0) : null),
        driving = e.cars.filter((c: SF.Car) => !c.retired && !c.dq && !c.done && c.laps.length),
        open = driving.length > 0 && driving.every((c: SF.Car) => c.laps.length >= 2),
        first = all === null,
        bests: (number | null)[] = all || T.overall(e.cars);
      e.cars.forEach((c: SF.Car) => {
        let m = seen.get(c);
        if (!m) {
          m = { start: null, live: [null, null, null], laps: c.laps.length, own: T.bestsOf(c), ideal: sum(T.bestsOf(c)) };
          seen.set(c, m);
        }
        const v = () => who(c);
        // a sector that ended: k 0 to 2, its time; the call that fits best, one per sector
        const ended = (k: number, ms: number | null | undefined, silent = false) => {
          if (!(ms != null && ms > 0) || first || ctx.phase !== 'running') return;
          const top = [bests[k], ...[...seen].filter(([x]) => x !== c).map(([, x]) => x.live[k])].filter(x => x != null) as number[],
            words = () => ({ ...v(), sector: k + 1, time: say(ms), _time: ms });
          if (silent) return;
          if (open && top.length && ms < Math.min(...top) && enabled('sectorbest')) emit('sectorbest', words());
          else if (open && m!.own[k] != null && ms < m!.own[k]! && enabled('sectorpb')) emit('sectorpb', words());
          else if (m!.own[k] != null && c.laps.length >= 2 && ms - m!.own[k]! >= Math.max(100, m!.own[k]! * 0.05) && enabled('sectorloss'))
            emit('sectorloss', { ...words(), off: root.Announcer.speakDiff(ms - m!.own[k]!, cfg.spokenDecimals) });
          else if (enabled('sectortime')) emit('sectortime', words());
        };
        if (c.laps.length > m.laps) {
          // the lap is over: its third sector (and the others, when the line was crossed before they were looked at)
          const n = c.laps.length - 1,
            s: (number | null)[] | null = c.sectors?.[n] || null,
            valid = !c.bad?.[n] && !c.invalid?.includes(n) && !c.removed?.includes(n);
          if (s && valid) {
            const now = T.overall(e.cars),
              whole = s.every(x => x != null),
              purple = open && !first && whole && s.every((x, k) => x! <= now[k]!) && enabled('sectorall');
            s.forEach((x, k) => {
              if (m!.live[k] == null) ended(k, x, purple && k === 2);
            });
            if (purple && ctx.phase === 'running') emit('sectorall', { ...v(), time: say(c.laps[n]), _time: c.laps[n] });
            if (whole && ctx.phase === 'running') emit('sectorlap', { ...v(), sectors: root.Announcer.listed(s.map(x => say(x!))) });
          }
          m.own = T.bestsOf(c);
          const ideal = sum(m.own);
          if (ideal != null && m.ideal != null && ideal < m.ideal && c.laps.length > 2 && ctx.phase === 'running')
            emit('ideallap', { ...v(), time: say(ideal), _time: ideal });
          m.ideal = ideal;
          m.live = [null, null, null];
        }
        m.laps = c.laps.length;
        const run = c.sectorRun;
        if (run && run.start === c.last) {
          if (m.start !== run.start) m.live = [null, null, null];
          m.start = run.start;
          const [a, b] = run.at,
            t = [a != null ? a - c.last : null, a != null && b != null ? b - a : null];
          t.forEach((x, k) => {
            if (x == null || m!.live[k] != null) return;
            ended(k, x);
            m!.live[k] = x;
          });
        } else m.live = [null, null, null];
      });
      all = T.overall(e.cars);
    };
  }
  // the pit penalty that the penalty points still ask of a car, in seconds
  const ladderStop = (c: SF.Car) => (c.pending || []).filter(p => p.ladderTier).reduce((n: number, p) => n + (p.seconds || 0), 0);
  const tyreName = (e: SF.Race, code: string) => {
    const W = typeof module !== 'undefined' ? require!('./weather.js') : root.Wx;
    return W.withTyres(e.cfg?.tyrewear?.tyres).tyreName(code);
  };
  function resultCalls(session: SF.Session & { multiclass?: SF.MultiClassProfile }, options: { spokenDecimals?: number } = {}) {
    const rivals = typeof module !== 'undefined' ? require!('./virtualrival.js') : root.VirtualRival;
    const rows = rivals ? rivals.savedStandings(session) : session.standings || [],
      winner = rows.find((r: SF.Standing) => r.pos === 1 && !r.dq && !r.retired),
      // (one race: a car has one lane, which a recorded voice says; the rows of heats have none)
      laneOf = (row: object) => {
        const { lane } = row as { lane?: number };
        return typeof lane === 'number' && Number.isInteger(lane) ? { lane: lane + 1 } : {};
      },
      out: SF.AudioCallOut[] = [{ call: 'resultsfinal', vars: {} }];
    if (session.multiclass?.announcements)
      (session.classStandings || [])
        .filter((r: any) => r.classPos === 1 && !r.dq && !r.retired && r.laps > 0) // any: a class standings row: its laps (Num or null) are compared with 0, which the types forbid
        .forEach((r: SF.ClassStanding) =>
          out.push({
            call: 'classwinner',
            vars: {
              driver: r.driverName || r.teamName,
              classname: r.className,
              classposition: 1,
              classpoints: r.classPoints ?? '',
              ...laneOf(r)
            },
            facts: { driverId: r.driverId || '', place: 1 }
          })
        );
    // (a qualifying or a practice has no winner: who was fastest was said at the finish)
    if (winner && !['qualifying', 'practice'].includes(String(session.sessionType || '')))
      out.push({
        call: 'finalwinner',
        vars: {
          ...laneOf(winner),
          driver: winner.driverName || winner.teamName || '',
          name: winner.driverName || '',
          team: winner.teamName || '',
          car: winner.carName || '',
          position: 'first',
          lapscompleted: winner.laps,
          pointstotal: winner.penaltyPoints ?? '',
          best: Number.isFinite(winner.best) ? root.Announcer.speakTime(winner.best, options.spokenDecimals) : ''
        },
        facts: { driverId: winner.driverId || '', place: 1 }
      });
    return out;
  }
  function champCalls(view: any) {
    // any: ChampPts.awardView's result, whose shape depends on its state
    if (view.state !== 'race' || !view.awarded) return [];
    const out: SF.AudioCallOut[] = [],
      seen = new Set(),
      rows = (view.rows || []).flatMap((r: any) => (r.kind === 'team' ? [r, ...(r.members || [])] : [r])); // any: a row of the panel after a race: a team's row and its drivers' rows mixed
    rows
      .filter((r: any) => !r.guest && r.total != null && !r.noPoints && !r.short) // any: a row of the panel after a race: a team's row or a driver's
      .forEach((r: any) => {
        // any: a row of the panel after a race: a team's row or a driver's
        const key = (r.kind === 'team' ? 't:' : 'd:') + (r.driverId || r.teamId || r.name);
        if (seen.has(key)) return;
        seen.add(key);
        out.push({
          call: 'roundpoints',
          vars: {
            driver: r.name,
            name: r.name,
            round: view.round,
            roundpoints: r.round,
            championshippoints: r.total,
            championshipposition: root.Announcer.ordinal(r.pos)
          },
          facts: { driverId: r.driverId || '', place: r.pos }
        });
      });
    const after = view.after?.drivers || [],
      before = view.before?.drivers || [],
      leaders = after.filter((r: SF.ChampDriverRow) => r.pos === 1),
      prior = before.filter((r: SF.ChampDriverRow) => r.pos === 1).map((r: SF.ChampDriverRow) => r.id);
    leaders.forEach((r: SF.ChampDriverRow) => {
      const vars = { driver: r.name, name: r.name, championshippoints: r.total, championshipposition: 'first' };
      if (!prior.includes(r.id)) out.push({ call: 'champleader', vars, facts: { driverId: r.id, place: 1 } });
      if (view.decided === view.total && view.total > 0) out.push({ call: 'champwinner', vars, facts: { driverId: r.id, place: 1 } });
    });
    return out;
  }
  const api = {
    SETTINGS,
    cleanSettings,
    definitions,
    VALUES,
    GLOBAL,
    DRIVER,
    variablesFor,
    inspect,
    category,
    title,
    TONES,
    LIKE,
    OLD_LINES,
    OLD_OFF,
    rank,
    extend,
    on,
    raceValues,
    driverValues,
    monitor,
    span,
    reasonOf,
    ladderStop,
    resultCalls,
    champCalls
  };
  root.AudioCalls = api;
  if (typeof module !== 'undefined') module.exports = api;
  return api;
})(typeof window !== 'undefined' ? window : globalThis);
declare var AudioCalls: typeof AudioCallsLib;
