'use strict';
const backend=process.argv[2]||'json';if(!['json','sqlite'].includes(backend))throw Error('Choose json or sqlite.');process.env.SF_RESULTS_BACKEND=backend;
require('./qualified-ui.cts')('results-repair-electron.cts',require('node:path').resolve(__dirname,'../../../outputs/results-repair',backend),120000);
