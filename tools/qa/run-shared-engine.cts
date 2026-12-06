'use strict';
const backend=process.argv[2]||'json';if(!['json','sqlite'].includes(backend))throw Error('Choose json or sqlite.');process.env.SF_SHARED_ENGINE_BACKEND=backend;
require('./qualified-ui.cts')('shared-engine-electron.cts',require('node:path').resolve(__dirname,'../../../outputs/shared-engine-ui',backend),120000);
