// OHIF reads only /dicom-web on its own host. The gateway lets a session read the one study of its launch, so the study list is off.
window.config = {
  routerBasename: '/',
  showStudyList: false,
  extensions: [],
  modes: [],
  defaultDataSourceName: 'medicuria',
  dataSources: [{
    namespace: '@ohif/extension-default.dataSourcesModule.dicomweb',
    sourceName: 'medicuria',
    configuration: {
      friendlyName: 'Medicuria PACS', name: 'medicuria',
      qidoRoot: '/dicom-web', wadoRoot: '/dicom-web', wadoUriRoot: '/dicom-web',
      qidoSupportsIncludeField: false, imageRendering: 'wadors', thumbnailRendering: 'wadors',
      enableStudyLazyLoad: true, supportsFuzzyMatching: false, supportsWildcard: false, dicomUploadEnabled: false, omitQuotationForMultipartRequest: true
    }
  }]
};
