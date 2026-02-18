import { registerLicense } from '@syncfusion/ej2-base';

const LICENSE_KEY =
  process.env.REACT_APP_SYNCFUSION_LICENSE ||
  'Ngo9BigBOggjHTQxAR8/V1JFaF5cXGRCf1FpRmJGdld5fUVHYVZUTXxaS00DNHVRdkdmWH9ecXRXRmRdU0ZxXkJWYEg=';

registerLicense(LICENSE_KEY);
