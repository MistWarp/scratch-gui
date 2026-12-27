const SecurityModals = {
    RecordAudio: 'RecordAudio',
    RecordVideo: 'RecordVideo',
    Geolocate: 'Geolocate',
    UnsandboxedFromFile: 'UnsandboxedFromFile'
};

const ASK_METHODS = {
    camera: 'canRecordVideo',
    location: 'canGeolocate',
    microphone: 'canRecordAudio'
};

export {ASK_METHODS};
export default SecurityModals;
