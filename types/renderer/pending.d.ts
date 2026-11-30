// The page globals of renderer files still in JavaScript (docs/typescript-plan.md, phase 4), each from the file named beside it: `any` until that file
// becomes .ts and declares its own (`declare var X: typeof XLib`), when its line here goes. tests/typescript.test.js checks each still comes from a .js file.
declare var AdjustPad: any; // renderer/adjustpad.js
declare var ArduinoBox: any; // renderer/arduinobox.js
declare var Avatars: any; // renderer/avatars.js
declare var Banner: any; // renderer/banner.js
declare var CatalogueThumbnails: any; // renderer/cataloguethumbnails.js
declare var Dialog: any; // renderer/dialogs.js
declare var DriverProgress: any; // renderer/driverprogress.js
declare var DsTiming: any; // renderer/dstiming.js
declare var FormUI: any; // renderer/formui.js
declare var Hardware: any; // renderer/hardware.js
declare var Icons: any; // renderer/icons.js
declare var PaddockBrowser: any; // renderer/paddockbrowser.js
declare var PaddockHistorical: any; // renderer/paddockhistorical.js (a const there: that file has module.exports, so TypeScript reads it as a module)
declare var PaddockShared: any; // renderer/paddockshared.js
declare var PaddockSpecs: any; // renderer/paddockspecs.js
declare var ParallelPort: any; // renderer/parallel.js
declare var Picture: any; // renderer/picture.js
declare var PushSave: any; // renderer/pushsave.js
declare var RaceSystems: any; // renderer/racesystems.js
declare var RailForm: any; // renderer/railform.js
declare var Report: any; // renderer/report.js (the page's Report; the DOM's Reporting API names a type Report too)
declare var Rot: any; // renderer/rotation.js
declare var SensorTest: any; // renderer/sensortest.js
declare var SetupWizard: any; // renderer/setupwizard.js
declare var SetupWords: any; // renderer/setupwords.js
declare var Stats: any; // renderer/stats.js
declare var SystemWords: any; // renderer/systemwords.js
declare var TrackDesignUI: any; // renderer/trackdesignui.js
declare var Trackmate: any; // renderer/trackmate.js
declare var TyreWear: any; // renderer/tyrewear.js
declare var ViewSet: any; // renderer/viewset.js
declare var VirtualRival: any; // renderer/virtualrival.js
declare var Widgets: any; // renderer/widgets.js
declare var Wx: any; // renderer/weather.js
