import { registerLicense } from '@syncfusion/ej2-base';

const LICENSE_KEY =
  process.env.REACT_APP_SYNCFUSION_LICENSE ||
  'Ngo9BigBOggjHTQxAR8/V1JGaF5cXGpCf1FpRmJGdld5fUVHYVZUTXxa500DNHVRdkdlWX1ccHVVR2VZVUZyV0RWYEs=';

registerLicense(LICENSE_KEY);
