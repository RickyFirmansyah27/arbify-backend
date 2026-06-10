import { EventEmitter } from 'events';
import { Logger } from '../logger/index.js';
import { GetCachedScan } from '../../core/usecases/scanner/scannerService.js';
import { FetchWhaleAlertsLive } from '../../adapters/gateways/WhaleAlertGateway.js';

const log = Logger.with('AppEventBus');

class AppEventBus extends EventEmitter {
  constructor() {
    super();
    this.setMaxListeners(500);
    this._opportunitiesInterval = null;
    this._whaleAlertsInterval = null;
    this._lastScanTimestamp = 0;
    this._cachedWhaleAlerts = [];
    this._lastWhaleAlertPoll = 0;
  }

  startOpportunitiesBroadcast() {
    if (this._opportunitiesInterval) return;
    log.info('Starting server-side opportunities broadcast (2s interval)');
    this._opportunitiesInterval = setInterval(() => {
      try {
        const scan = GetCachedScan();
        if (!scan) return;
        if (scan.scanTimestamp === this._lastScanTimestamp) return;
        this._lastScanTimestamp = scan.scanTimestamp;
        this.emit('opportunities', scan);
      } catch (err) {
        log.error(`Opportunities broadcast error: ${err.message}`);
      }
    }, 2000);
  }

  stopOpportunitiesBroadcast() {
    if (this._opportunitiesInterval) {
      clearInterval(this._opportunitiesInterval);
      this._opportunitiesInterval = null;
      log.info('Stopped opportunities broadcast');
    }
  }

  startWhaleAlertsBroadcast() {
    if (this._whaleAlertsInterval) return;
    log.info('Starting server-side whale alerts broadcast (60s interval)');
    const poll = async () => {
      try {
        this._cachedWhaleAlerts = await FetchWhaleAlertsLive();
        this._lastWhaleAlertPoll = Date.now();
        this.emit('whale-alerts', this._cachedWhaleAlerts);
      } catch (err) {
        log.error(`Whale alerts broadcast error: ${err.message}`);
      }
    };
    poll();
    this._whaleAlertsInterval = setInterval(poll, 60000);
  }

  stopWhaleAlertsBroadcast() {
    if (this._whaleAlertsInterval) {
      clearInterval(this._whaleAlertsInterval);
      this._whaleAlertsInterval = null;
      log.info('Stopped whale alerts broadcast');
    }
  }

  getCachedWhaleAlerts() {
    return this._cachedWhaleAlerts;
  }

  getLastWhaleAlertPoll() {
    return this._lastWhaleAlertPoll;
  }

  destroy() {
    this.stopOpportunitiesBroadcast();
    this.stopWhaleAlertsBroadcast();
    this.removeAllListeners();
  }
}

export const appEventBus = new AppEventBus();
