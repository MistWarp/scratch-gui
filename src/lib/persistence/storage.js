import ScratchStorage from '@turbowarp/scratch-storage';

import defaultProject from '../default-project';
import {hasBridge, bridgeFetch} from '../community/embed-bridge';
import {cachedFetchBuffer, isContentAddressedFile} from '../community/cached-fetch';
import {fetchPlayerFile, playerFileFormat} from '../../modules/player-sounds';

/**
 * Wrapper for ScratchStorage which adds default web sources.
 * @todo make this more configurable
 */
class Storage extends ScratchStorage {
    constructor () {
        super();
        this.AssetType.CustomAsset = {
            contentType: 'application/octet-stream',
            name: 'CustomAsset',
            runtimeFormat: 'bin',
            immutable: true
        };
        this.cacheDefaultProject();
    }
    addOfficialScratchWebStores () {
        this.addWebStore(
            [this.AssetType.Project],
            this.getProjectGetConfig.bind(this),
            this.getProjectCreateConfig.bind(this),
            this.getProjectUpdateConfig.bind(this)
        );
        this.addWebStore(
            [
                this.AssetType.ImageVector,
                this.AssetType.ImageBitmap,
                this.AssetType.Sound,
                this.AssetType.Font,
                this.AssetType.CustomAsset
            ],
            this.getAssetGetConfig.bind(this),
            // We set both the create and update configs to the same method because
            // storage assumes it should update if there is an assetId, but the
            // asset store uses the assetId as part of the create URI.
            this.getAssetCreateConfig.bind(this),
            this.getAssetCreateConfig.bind(this)
        );
    }
    setPlayerSounds (playerSounds) {
        this.playerSounds = playerSounds;
    }
    addMistWarpAssetStore (assetsBase, mirrorBase) {
        const base = assetsBase.replace(/\/+$/, '');
        const mirror = mirrorBase ? mirrorBase.replace(/\/+$/, '') : null;
        if (this.mistwarpAssetsBase) {
            this.mistwarpAssetsBase = base;
            this.mistwarpAssetsMirror = mirror;
            return;
        }
        this.mistwarpAssetsBase = base;
        this.mistwarpAssetsMirror = mirror;
        const supportedAssetTypes = new Set([
            this.AssetType.ImageVector.name,
            this.AssetType.ImageBitmap.name,
            this.AssetType.Sound.name,
            this.AssetType.Font.name,
            this.AssetType.CustomAsset.name
        ]);
        const fetchAsset = hasBridge() ?
            url => bridgeFetch(url) :
            (url, file) => cachedFetchBuffer(url, {immutable: isContentAddressedFile(file)});
        const fetchFromStores = file => {
            const primary = `${this.mistwarpAssetsBase}/${file}`;
            if (!this.mistwarpAssetsMirror) return fetchAsset(primary, file);
            return fetchAsset(`${this.mistwarpAssetsMirror}/${file}`, file).catch(() => fetchAsset(primary, file));
        };
        this.addHelper({
            load: (assetType, assetId, dataFormat) => {
                if (!assetType || !supportedAssetTypes.has(assetType.name)) {
                    return null;
                }
                return fetchPlayerFile(this.playerSounds, `${assetId}.${dataFormat}`, fetchFromStores)
                    .then(buffer => {
                        const data = new Uint8Array(buffer);
                        const format = hasBridge() || this.playerSounds ?
                            playerFileFormat(dataFormat, data) :
                            dataFormat;
                        return this.createAsset(assetType, format, data, assetId);
                    });
            }
        });
    }
    setProjectHost (projectHost) {
        this.projectHost = projectHost;
    }
    setProjectToken (projectToken) {
        this.projectToken = projectToken;
    }
    getProjectGetConfig (projectAsset) {
        const path = `${this.projectHost}/${projectAsset.assetId}`;
        const qs = this.projectToken ? `?token=${this.projectToken}` : '';
        return path + qs;
    }
    getProjectCreateConfig () {
        return {
            url: `${this.projectHost}/`,
            withCredentials: true
        };
    }
    getProjectUpdateConfig (projectAsset) {
        return {
            url: `${this.projectHost}/${projectAsset.assetId}`,
            withCredentials: true
        };
    }
    setAssetHost (assetHost) {
        this.assetHost = assetHost;
    }
    getAssetGetConfig (asset) {
        return `${this.assetHost}/internalapi/asset/${asset.assetId}.${asset.dataFormat}/get/`;
    }
    getAssetCreateConfig (asset) {
        return {
            // There is no such thing as updating assets, but storage assumes it
            // should update if there is an assetId, and the asset store uses the
            // assetId as part of the create URI. So, force the method to POST.
            // Then when storage finds this config to use for the "update", still POSTs
            method: 'post',
            url: `${this.assetHost}/${asset.assetId}.${asset.dataFormat}`,
            withCredentials: true
        };
    }
    setTranslatorFunction (translator) {
        this.translator = translator;
        this.cacheDefaultProject();
    }
    cacheDefaultProject () {
        const defaultProjectAssets = defaultProject(this.translator);
        defaultProjectAssets.forEach(asset => this.builtinHelper._store(
            this.AssetType[asset.assetType],
            this.DataFormat[asset.dataFormat],
            asset.data,
            asset.id
        ));
    }
}

const storage = new Storage();

export default storage;
