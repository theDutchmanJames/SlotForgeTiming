'use strict';
require('./qualified-ui.cts')('shared-thumbnails-electron.cts',require('node:path').resolve(__dirname,'../../../outputs/shared-thumbnails/'+(process.env.SF_THUMBNAIL_QA_SQLITE==='1'?'ui-sqlite':'ui')),150000);
