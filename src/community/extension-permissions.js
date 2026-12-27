import {
    AppWindow, Blocks, Camera, Clipboard, Code2, MapPin, MessageSquare, MonitorUp, Save, ScanSearch, Usb, Wifi
} from 'lucide-react';

export const PERMISSIONS = {
    'network': {icon: Wifi, label: 'Connects to other websites'},
    'runs-code': {icon: Code2, label: 'Runs code it creates while the project plays'},
    'browser-storage': {icon: Save, label: 'Saves data in your browser'},
    'page': {icon: AppWindow, label: 'Changes the page around the project'},
    'clipboard': {icon: Clipboard, label: 'Uses the clipboard'},
    'location': {icon: MapPin, label: 'Asks where you are'},
    'camera-or-microphone': {icon: Camera, label: 'Asks for the camera or microphone'},
    'screen': {icon: MonitorUp, label: 'Asks to record the screen'},
    'devices': {icon: Usb, label: 'Connects to devices'},
    'editor-internals': {icon: Blocks, label: 'Works directly with the editor and project'},
    'messaging': {icon: MessageSquare, label: 'Sends messages to other windows'},
    'hidden-global-access': {icon: ScanSearch, label: 'Looks up browser features by name while it runs'}
};

export const knownPermissions = names => names.filter(name => PERMISSIONS[name]);
