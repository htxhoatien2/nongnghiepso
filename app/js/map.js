/**
 * ============================================================================
 * AGRIGIS UNIFIED SCIENTIFIC MAP & SPATIAL ENGINE
 * Features: View, Layer switch, GPS, Native Drawing, Vertex Editing,
 * Measurement, Property Management, GeoJSON/KML Import & Export
 * ============================================================================
 */

const AgriMap = {
  map: null,
  geoJsonLayer: null,
  landmarksLayer: null,
  zoneLabelsLayer: null,
  parcelsLayer: null,
  baseLayers: {},
  currentBaseLayerName: 'google_hybrid',
  selectedFeature: null,
  selectedLayer: null,
  showLandmarks: true,
  showZoneLabels: true,
  showParcelLabels: true,
  currentFilterType: 'all',
  currentThemeLayer: 'area', // 'area' | 'supplies' | 'fund' | 'purchasing'
  highlightedFarmerName: null,
  quickVertexEditMode: false,
  vertexHistory: [],
  midpointMarkers: [],
  searchDebounceTimer: null,
  pinnedZones: [],
  isApplyingRemoteState: false,
  pendingRemoteUserState: null,
  userStateSyncTimer: null,
  lastSyncedStateSig: '',
  
  // Drawing State
  drawMode: null, // 'polygon' | 'measure_distance' | 'measure_area' | 'edit' | null
  drawPoints: [],
  drawMarkers: [],
  tempPolyline: null,
  tempPolygon: null,
  
  // GPS State
  userMarker: null,
  userAccuracyCircle: null,

  // Danh mục Địa Danh / Mốc Trọng Yếu Xã Hòa Tiến (Landmarks & POIs)
  landmarks: [
    {
      id: 'htx_hoatien2',
      name: 'Trụ sở HTX Nông Nghiệp Hòa Tiến 2',
      type: 'office',
      lat: 15.9682,
      lng: 108.1975,
      icon: 'building-2',
      color: '#059669',
      desc: 'Trung tâm điều hành sản xuất, tập kết lúa & cung ứng giống J02'
    },
    {
      id: 'ubnd_hoatien',
      name: 'UBND Xã Hòa Tiến',
      type: 'gov',
      lat: 15.9670,
      lng: 108.2010,
      icon: 'landmark',
      color: '#dc2626',
      desc: 'Trung tâm hành chính xã Hòa Tiến, Huyện Hòa Vang'
    },
    {
      id: 'tram_bom_lachau',
      name: 'Trạm Bơm Thủy Lợi La Châu',
      type: 'pump',
      lat: 15.9635,
      lng: 108.1920,
      icon: 'waves',
      color: '#0284c7',
      desc: 'Trạm bơm điều tiết nước chính cho 85 xứ đồng sản xuất'
    },
    {
      id: 'cong_baubut',
      name: 'Cống Thủy Nông Bàu Bút',
      type: 'gate',
      lat: 15.9610,
      lng: 108.1995,
      icon: 'shield',
      color: '#0284c7',
      desc: 'Hệ thống cống điều tiết, ngăn mặn, giữ ngọt & xả lũ'
    },
    {
      id: 'cho_letrach',
      name: 'Chợ Lệ Trạch',
      type: 'market',
      lat: 15.9715,
      lng: 108.2030,
      icon: 'shopping-bag',
      color: '#d97706',
      desc: 'Khu vực trung tâm thương mại, giao thương nông sản Hòa Tiến'
    },
    {
      id: 'tram_giong_j02',
      name: 'Khu Cánh Đồng Mẫu Lớn Giống J02',
      type: 'field',
      lat: 15.9655,
      lng: 108.1945,
      icon: 'sprout',
      color: '#10b981',
      desc: 'Vùng sản xuất trọng điểm lúa thuần chất lượng cao J02'
    },
    {
      id: 'dinh_leson',
      name: 'Đình Làng Lệ Sơn',
      type: 'culture',
      lat: 15.9690,
      lng: 108.1915,
      icon: 'flag',
      color: '#7c3aed',
      desc: 'Di tích văn hóa lịch sử thôn Lệ Sơn - Mốc định hướng Tây'
    },
    {
      id: 'thcs_nguyenphuhuong',
      name: 'Trường THCS Nguyễn Phú Hường',
      type: 'school',
      lat: 15.9660,
      lng: 108.2050,
      icon: 'graduation-cap',
      color: '#2563eb',
      desc: 'Điểm mốc định hướng giao thông trục Đông xã Hòa Tiến'
    },
    {
      id: 'nga_tu_letrach',
      name: 'Ngã Tư Lệ Trạch (ĐT605)',
      type: 'traffic',
      lat: 15.9730,
      lng: 108.2045,
      icon: 'navigation-2',
      color: '#475569',
      desc: 'Nút giao thông huyết mạch kết nối vận chuyển nông sản'
    }
  ],

  init() {
    if (this.map) return;

    // Centered at Hòa Tiến agricultural fields (~15.9660 N, 108.1975 E)
    const defaultCenter = [15.9660, 108.1975];
    const defaultZoom = 15;

    // 1. Create Leaflet Map Instance
    this.map = L.map('leaflet-map', {
      center: defaultCenter,
      zoom: defaultZoom,
      zoomControl: false,
      attributionControl: false
    });

    // 2. Add Zoom control to bottom-right
    L.control.zoom({ position: 'bottomright' }).addTo(this.map);

    // 3. Tile Basemap Layers with Full Google Hybrid & Road Support
    this.baseLayers = {
      // Google Hybrid: Vệ tinh sắc nét + Đầy đủ tên đường, tên thôn xóm, địa danh Google
      google_hybrid: L.tileLayer('https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', {
        maxZoom: 20,
        subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
        attribution: 'Google Hybrid'
      }),
      // Google Maps: Bản đồ đường sá chuẩn Google
      google: L.tileLayer('https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', {
        maxZoom: 20,
        subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
        attribution: 'Google Maps'
      }),
      // Esri Satellite Hybrid (Ảnh vệ tinh Esri + Nhãn địa danh & Giao thông)
      hybrid: L.layerGroup([
        L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
          maxZoom: 19,
          attribution: 'Esri Satellite'
        }),
        L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', {
          maxZoom: 19,
          opacity: 0.95
        }),
        L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}', {
          maxZoom: 19,
          opacity: 0.95
        })
      ]),
      // OSM OpenStreetMap
      osm: L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: 'OpenStreetMap'
      })
    };

    // Add default Google Hybrid basemap
    this.baseLayers.google_hybrid.addTo(this.map);

    // 4. Render Agricultural Zones GeoJSON
    this.renderGeoJSON();

    // 5. Render Important Landmarks & Permanent Zone Labels & Parcels Layer
    this.landmarksLayer = L.layerGroup().addTo(this.map);
    this.zoneLabelsLayer = L.layerGroup().addTo(this.map);
    this.parcelsLayer = L.layerGroup().addTo(this.map);
    this.renderLandmarks();
    this.renderZoneLabels();

    // 6. Setup Map Interaction Events
    this.renderLegend();
    this.setupMapClickEvents();
    this.bindUIEvents();

    // 7. Sync viewport pan/zoom to account state (debounced, skips remote echo)
    this.map.on('moveend', () => {
      if (!this.isApplyingRemoteState && !this.drawMode) {
        this.scheduleUserStateSync(false);
      }
    });

    // Apply any pending account map state received before map initialized
    if (this.pendingRemoteUserState) {
      const pending = this.pendingRemoteUserState;
      this.pendingRemoteUserState = null;
      setTimeout(() => this.applyRemoteUserState(pending), 120);
    } else if (window.AgriSync && typeof AgriSync.pullGisUserState === 'function') {
      setTimeout(() => AgriSync.pullGisUserState(true), 250);
    }

    // Auto invalidate size on load & resize
    setTimeout(() => {
      if (this.map) {
        this.map.invalidateSize(true);
      }
    }, 100);

    window.addEventListener('resize', () => {
      if (this.map) this.map.invalidateSize(true);
    });

    console.log('AgriMap initialized successfully with Google Hybrid & Landmarks & Parcels Layer.');
  },

  // =========================================================================
  // 1. GEOJSON RENDERING & LAYER MANAGEMENT
  // =========================================================================

  // =========================================================================
  // 1.1. THEMATIC LAYERS (4 GÓC NHÌN NGHIỆP VỤ HTX) & DYNAMIC LEGEND
  // =========================================================================
  normalizeSearchText(str) {
    if (!str) return '';
    return String(str)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase()
      .trim();
  },

  getSupplyZoneStatusMap() {
    const map = new Map();
    const dataStore = (typeof AgriData !== 'undefined' && AgriData) || (typeof window !== 'undefined' && window.AgriData);
    if (!dataStore || typeof dataStore.getSupplyCampaigns !== 'function') return map;
    const campaigns = dataStore.getSupplyCampaigns() || [];
    campaigns.forEach(camp => {
      const rows = Array.isArray(camp.rows) ? camp.rows : [];
      const dist = (camp.distributions && typeof camp.distributions === 'object') ? camp.distributions : {};
      rows.forEach(row => {
        const key = this.normalizeSearchText(row.xu_dong);
        if (!key) return;
        const entry = map.get(key) || { total: 0, received: 0, pct: 0 };
        entry.total += 1;
        if (dist[row.id] && dist[row.id].status === 'received') {
          entry.received += 1;
        }
        entry.pct = entry.total > 0 ? Math.round((entry.received / entry.total) * 100) : 0;
        map.set(key, entry);
      });
    });
    return map;
  },

  getPurchasingZoneSet() {
    const set = new Set();
    const dataStore = (typeof AgriData !== 'undefined' && AgriData) || (typeof window !== 'undefined' && window.AgriData);
    const sessions = (dataStore && dataStore.data && Array.isArray(dataStore.data.purchasing_sessions))
      ? dataStore.data.purchasing_sessions
      : [];
    sessions.forEach(s => {
      const key = this.normalizeSearchText(s.xu_dong);
      if (key) set.add(key);
    });
    return set;
  },

  getZoneThemeColor(feature) {
    const props = (feature && feature.properties) || {};
    const area = parseFloat(props.tong_dt) || 0;
    const zoneNorm = this.normalizeSearchText(props.name);

    if (this.currentThemeLayer === 'supplies') {
      const statusMap = this._cachedSupplyStatusMap || this.getSupplyZoneStatusMap();
      let st = statusMap.get(zoneNorm);
      if (!st && zoneNorm) {
        for (const [k, v] of statusMap.entries()) {
          if (k === zoneNorm || k.startsWith(zoneNorm + ' ') || zoneNorm.startsWith(k + ' ')) {
            st = st ? { total: st.total + v.total, received: st.received + v.received, pct: 0 } : { ...v };
          }
        }
        if (st) st.pct = st.total > 0 ? Math.round((st.received / st.total) * 100) : 0;
      }
      if (!st || st.total === 0) return '#94a3b8'; // Chưa có đợt cấp phát
      if (st.pct >= 100) return '#059669'; // Đã phát đủ
      if (st.pct > 0) return '#f59e0b'; // Đang phát dở
      return '#ef4444'; // Chưa phát
    }

    if (this.currentThemeLayer === 'fund') {
      if (this.zoneHasRentedPlots(props.name)) return '#7c3aed'; // Có thửa thuê / tích tụ
      const q1 = parseFloat(props.quy_1) || 0;
      const q2 = parseFloat(props.quy_2) || 0;
      if (q2 > q1 && q2 > 0) return '#0284c7'; // Chủ yếu Quỹ 2
      return '#10b981'; // Chủ yếu Quỹ 1
    }

    if (this.currentThemeLayer === 'purchasing') {
      const pSet = this._cachedPurchasingZoneSet || this.getPurchasingZoneSet();
      if (pSet.has(zoneNorm)) return '#d97706'; // Đã có phiên cân thu mua
      return '#94a3b8'; // Chưa cân thu mua
    }

    return this.getZoneColor(area);
  },

  setThemeLayer(themeName) {
    if (!['area', 'supplies', 'fund', 'purchasing'].includes(themeName)) return;
    this.currentThemeLayer = themeName;
    if (typeof document !== 'undefined' && document.querySelectorAll) {
      document.querySelectorAll('.theme-layer-card').forEach(card => {
        card.classList.toggle('active', card.dataset.theme === themeName);
      });
    }
    this.renderGeoJSON(this.currentFilterType || 'all');
    this.renderLegend();
    this.scheduleUserStateSync(true);
  },

  renderLegend() {
    const el = document.getElementById('map-legend');
    if (!el) return;
    const legends = {
      area: [
        { color: '#059669', label: '> 2.0 ha' },
        { color: '#3b82f6', label: '1 - 2 ha' },
        { color: '#f59e0b', label: '< 1 ha' }
      ],
      supplies: [
        { color: '#059669', label: 'Đủ 100%' },
        { color: '#f59e0b', label: 'Đang phát' },
        { color: '#ef4444', label: 'Chưa phát' },
        { color: '#94a3b8', label: 'Không áp dụng' }
      ],
      fund: [
        { color: '#7c3aed', label: 'Có thuê/tích tụ' },
        { color: '#10b981', label: 'Quỹ 1' },
        { color: '#0284c7', label: 'Quỹ 2' }
      ],
      purchasing: [
        { color: '#d97706', label: 'Đã cân lúa' },
        { color: '#94a3b8', label: 'Chưa cân' }
      ]
    };
    const items = legends[this.currentThemeLayer] || legends.area;
    el.innerHTML = items.map(it =>
      `<div class="legend-item"><span class="legend-color" style="background:${it.color};"></span> ${it.label}</div>`
    ).join('');
  },

  getFarmerZoneSet(farmerName) {
    const set = new Set();
    if (!farmerName || typeof AgriData === 'undefined' || !AgriData.findPlotsByFarmer) return set;
    const plots = AgriData.findPlotsByFarmer(farmerName) || [];
    plots.forEach(p => {
      if (p.xu_dong) set.add(this.normalizeSearchText(p.xu_dong));
    });
    return set;
  },

  getZoneColor(areaM2) {
    if (areaM2 >= 20000) return '#059669'; // Emerald (> 2 ha)
    if (areaM2 >= 10000) return '#3b82f6'; // Blue (1 - 2 ha)
    return '#f59e0b'; // Amber (< 1 ha)
  },

  zoneStyle(feature) {
    const color = AgriMap.getZoneThemeColor(feature);
    if (AgriMap.highlightedFarmerName) {
      const fZones = AgriMap._cachedFarmerZoneSet || AgriMap.getFarmerZoneSet(AgriMap.highlightedFarmerName);
      const isMatch = fZones.has(AgriMap.normalizeSearchText(feature?.properties?.name));
      if (isMatch) {
        return {
          fillColor: '#6366f1',
          weight: 3,
          opacity: 1,
          color: '#facc15',
          dashArray: '',
          fillOpacity: 0.45
        };
      }
      return {
        fillColor: color,
        weight: 1,
        opacity: 0.25,
        color: '#cbd5e1',
        dashArray: '2',
        fillOpacity: 0.06
      };
    }
    return {
      fillColor: color,
      weight: 1.5,
      opacity: 0.85,
      color: '#ffffff',
      dashArray: '2',
      fillOpacity: 0.34
    };
  },

  highlightStyle(feature) {
    const area = feature?.properties?.tong_dt || 0;
    return {
      fillColor: AgriMap.getZoneColor(area),
      weight: 2.5,
      opacity: 1,
      color: '#facc15', // Viền vàng nổi bật sắc nét
      dashArray: '4, 4',
      fillOpacity: 0.05 // Trong suốt để lộ 100% nền ảnh vệ tinh tự nhiên
    };
  },

  updateZoneCountChip() {
    const allChip = document.querySelector('.map-chip-filters .chip[data-filter="all"]');
    if (!allChip) return;
    const geoData = (typeof AgriData !== 'undefined' && AgriData.getGeoJSON) ? AgriData.getGeoJSON() : null;
    const count = (geoData && Array.isArray(geoData.features)) ? geoData.features.length : 0;
    allChip.textContent = `Tất cả (${count} Xứ đồng)`;
  },

  zoneHasRentedPlots(zoneName) {
    if (!zoneName || typeof AgriData === 'undefined' || !AgriData.findPlotsByZone) return false;
    const plots = AgriData.findPlotsByZone(zoneName);
    if (!Array.isArray(plots) || plots.length === 0) return false;
    return plots.some(p =>
      Boolean(p.is_rented) ||
      (p.ho_sx && p.chu_ruong && p.ho_sx.trim().toLowerCase() !== p.chu_ruong.trim().toLowerCase())
    );
  },

  refreshFromDataStore() {
    if (!this.map) return;
    const prevSelectedName = this.selectedFeature?.properties?.name || null;

    this.renderGeoJSON(this.currentFilterType || 'all');
    this.renderZoneLabels();

    if (prevSelectedName && this.geoJsonLayer) {
      let matchedLayer = null;
      let matchedFeature = null;
      this.geoJsonLayer.eachLayer(layer => {
        if (layer.feature && String(layer.feature.properties?.name || '').toLowerCase().trim() === prevSelectedName.toLowerCase().trim()) {
          matchedLayer = layer;
          matchedFeature = layer.feature;
        }
      });
      if (matchedFeature && matchedLayer) {
        this.selectedFeature = matchedFeature;
        this.selectedLayer = matchedLayer;
        this.geoJsonLayer.eachLayer(l => {
          this.geoJsonLayer.resetStyle(l);
          l.setStyle({ fillOpacity: 0.08, opacity: 0.35, weight: 1 });
        });
        matchedLayer.setStyle(this.highlightStyle(matchedFeature));
        matchedLayer.bringToFront();
        this.renderParcelsForZone(matchedFeature.properties.name, matchedFeature);
        const sheet = document.getElementById('map-bottom-sheet');
        if (sheet && sheet.classList.contains('open')) {
          this.showBottomSheet(matchedFeature.properties);
        }
      } else {
        this.closeBottomSheet();
      }
    }
  },

  captureUserState() {
    if (!this.map) return null;
    const center = this.map.getCenter();
    return {
      basemap: this.currentBaseLayerName || 'google_hybrid',
      filter_type: this.currentFilterType || 'all',
      show_landmarks: Boolean(this.showLandmarks),
      show_zone_labels: Boolean(this.showZoneLabels),
      show_parcel_labels: Boolean(this.showParcelLabels),
      pinned_zones: Array.isArray(this.pinnedZones) ? this.pinnedZones : [],
      last_view: {
        lat: Number(center.lat.toFixed(6)),
        lng: Number(center.lng.toFixed(6)),
        zoom: this.map.getZoom(),
        selected_zone: this.selectedFeature?.properties?.name || null,
        theme_layer: this.currentThemeLayer || 'area'
      }
    };
  },

  scheduleUserStateSync(immediate = false) {
    if (this.isApplyingRemoteState || !this.map) return;
    if (!window.AgriSync || typeof AgriSync.pushGisUserState !== 'function') return;
    if (!AgriSync.getCurrentUsername || !AgriSync.getCurrentUsername()) return;

    const doPush = () => {
      if (this.isApplyingRemoteState || !this.map) return;
      const state = this.captureUserState();
      if (!state) return;
      const sig = JSON.stringify(state);
      if (sig === this.lastSyncedStateSig) return;
      this.lastSyncedStateSig = sig;
      AgriSync.pushGisUserState(state);
    };

    if (this.userStateSyncTimer) {
      clearTimeout(this.userStateSyncTimer);
      this.userStateSyncTimer = null;
    }
    if (immediate) {
      doPush();
    } else {
      this.userStateSyncTimer = setTimeout(doPush, 900);
    }
  },

  applyRemoteUserState(state) {
    if (!state || typeof state !== 'object') return;
    if (!this.map) {
      this.pendingRemoteUserState = state;
      return;
    }
    if (this.drawMode) return; // Don't yank viewport while user is drawing boundaries

    this.isApplyingRemoteState = true;
    try {
      // 1. Basemap
      if (state.basemap && this.baseLayers[state.basemap] && state.basemap !== this.currentBaseLayerName) {
        this.setBasemap(state.basemap);
        const radio = document.querySelector(`input[name="basemap-radio"][value="${state.basemap}"]`);
        if (radio) radio.checked = true;
      }

      // 2. Layer visibility toggles
      if (typeof state.show_landmarks === 'boolean' && state.show_landmarks !== this.showLandmarks) {
        this.showLandmarks = state.show_landmarks;
        const chk = document.getElementById('chk-toggle-landmarks');
        if (chk) chk.checked = state.show_landmarks;
        this.renderLandmarks();
      }
      if (typeof state.show_zone_labels === 'boolean' && state.show_zone_labels !== this.showZoneLabels) {
        this.showZoneLabels = state.show_zone_labels;
        const chk = document.getElementById('chk-toggle-zone-labels');
        if (chk) chk.checked = state.show_zone_labels;
        this.renderZoneLabels();
      }
      if (typeof state.show_parcel_labels === 'boolean' && state.show_parcel_labels !== this.showParcelLabels) {
        this.showParcelLabels = state.show_parcel_labels;
        const chk = document.getElementById('chk-toggle-parcel-labels');
        if (chk) chk.checked = state.show_parcel_labels;
        if (!state.show_parcel_labels && this.parcelsLayer) {
          this.parcelsLayer.clearLayers();
        } else if (this.selectedFeature) {
          this.renderParcelsForZone(this.selectedFeature.properties.name, this.selectedFeature);
        }
      }

      // 3. Pinned zones
      if (Array.isArray(state.pinned_zones)) {
        this.pinnedZones = [...state.pinned_zones];
      }

      // 4. Filter chip
      if (state.filter_type && state.filter_type !== this.currentFilterType) {
        this.currentFilterType = state.filter_type;
        document.querySelectorAll('.map-chip-filters .chip').forEach(c => {
          c.classList.toggle('active', c.dataset.filter === state.filter_type);
        });
        this.renderGeoJSON(state.filter_type);
      }

      // 5. Viewport position, thematic layer & selected zone
      const lv = state.last_view;
      if (lv && lv.theme_layer && lv.theme_layer !== this.currentThemeLayer && ['area', 'supplies', 'fund', 'purchasing'].includes(lv.theme_layer)) {
        this.currentThemeLayer = lv.theme_layer;
        document.querySelectorAll('.theme-layer-card').forEach(card => {
          card.classList.toggle('active', card.dataset.theme === lv.theme_layer);
        });
        this.renderGeoJSON(this.currentFilterType || 'all');
        this.renderLegend();
      }
      if (lv && typeof lv.lat === 'number' && typeof lv.lng === 'number' && typeof lv.zoom === 'number') {
        const cur = this.map.getCenter();
        const moved = Math.abs(cur.lat - lv.lat) > 0.00005 || Math.abs(cur.lng - lv.lng) > 0.00005 || this.map.getZoom() !== lv.zoom;
        if (moved) {
          this.map.setView([lv.lat, lv.lng], lv.zoom, { animate: true });
        }
        const curSelName = this.selectedFeature?.properties?.name || null;
        if (lv.selected_zone && lv.selected_zone !== curSelName && this.geoJsonLayer) {
          let targetLayer = null;
          let targetFeature = null;
          this.geoJsonLayer.eachLayer(layer => {
            if (layer.feature && String(layer.feature.properties?.name || '').toLowerCase().trim() === String(lv.selected_zone).toLowerCase().trim()) {
              targetLayer = layer;
              targetFeature = layer.feature;
            }
          });
          if (targetFeature && targetLayer) {
            this.selectZone(targetFeature, targetLayer, true);
          }
        } else if (!lv.selected_zone && curSelName) {
          this.closeBottomSheet(true);
        }
      }

      const appliedState = this.captureUserState();
      if (appliedState) {
        this.lastSyncedStateSig = JSON.stringify(appliedState);
      }
    } finally {
      setTimeout(() => {
        this.isApplyingRemoteState = false;
      }, 650);
    }
  },

  forceSyncNow() {
    if (window.AgriSync && typeof window.AgriSync.syncGisNow === 'function') {
      window.AgriSync.syncGisNow();
    } else {
      alert('Hệ thống đồng bộ chưa sẵn sàng, vui lòng thử lại sau vài giây.');
    }
  },

  renderGeoJSON(filterType = 'all') {
    this.currentFilterType = filterType || 'all';
    if (this.geoJsonLayer) {
      this.map.removeLayer(this.geoJsonLayer);
    }

    const geoData = AgriData.getGeoJSON();
    if (!geoData) return;

    this.updateZoneCountChip();
    this._cachedSupplyStatusMap = this.getSupplyZoneStatusMap();
    this._cachedPurchasingZoneSet = this.getPurchasingZoneSet();
    this._cachedFarmerZoneSet = this.highlightedFarmerName ? this.getFarmerZoneSet(this.highlightedFarmerName) : null;

    this.geoJsonLayer = L.geoJSON(geoData, {
      filter: (feature) => {
        if (this.currentFilterType === 'all') return true;
        if (this.currentFilterType === 'quy1') return feature.properties.quy_1 > 0;
        if (this.currentFilterType === 'quy2') return feature.properties.quy_2 > 0;
        if (this.currentFilterType === 'rented') return this.zoneHasRentedPlots(feature.properties.name);
        return true;
      },
      style: this.zoneStyle,
      onEachFeature: (feature, layer) => {
        const props = feature.properties;

        // Tooltip
        layer.bindTooltip(`
          <div style="font-family: inherit; font-size: 12px; font-weight: 700; text-align: center; padding: 2px 4px;">
            🌾 ${props.name}<br>
            <span style="font-weight: 500; color: #059669;">${AgriData.formatArea(props.tong_dt)} (${props.dt_ha} ha)</span>
          </div>
        `, {
          direction: 'top',
          sticky: true,
          className: 'custom-map-tooltip'
        });

        // Click selection
        layer.on({
          mouseover: () => {
            if (this.selectedFeature !== feature && !this.drawMode) {
              layer.setStyle({ fillOpacity: 0.55, weight: 2.5 });
            }
          },
          mouseout: () => {
            if (this.selectedFeature !== feature && !this.drawMode) {
              if (this.selectedFeature) {
                layer.setStyle({ fillOpacity: 0.08, opacity: 0.35, weight: 1 });
              } else {
                this.geoJsonLayer.resetStyle(layer);
              }
            }
          },
          click: (e) => {
            if (this.drawMode) return; // Don't select when drawing
            L.DomEvent.stopPropagation(e);
            this.selectZone(feature, layer);
          }
        });
      }
    }).addTo(this.map);
  },

  selectZone(feature, layer, skipZoomAndSync = false) {
    this.selectedFeature = feature;
    this.selectedLayer = layer;

    // Reset all layers: make unselected zones subtle/dimmed
    this.geoJsonLayer.eachLayer(l => {
      this.geoJsonLayer.resetStyle(l);
      l.setStyle({ fillOpacity: 0.08, opacity: 0.35, weight: 1 });
    });

    if (layer) {
      // Selected zone: transparent fill to reveal parcel boundaries and satellite imagery
      layer.setStyle(this.highlightStyle(feature));
      layer.bringToFront();
      if (!skipZoomAndSync) {
        this.map.fitBounds(layer.getBounds(), { maxZoom: 17, padding: [40, 40] });
      }
    }

    // Render Sub-parcels & Farmer Name Badges
    this.renderParcelsForZone(feature.properties.name, feature);

    this.showBottomSheet(feature.properties);
    if (!skipZoomAndSync) {
      this.scheduleUserStateSync(false);
    }
  },

  renderParcelsForZone(zoneName, zoneFeature) {
    if (!this.parcelsLayer) return;
    this.parcelsLayer.clearLayers();

    if (!this.showParcelLabels || !zoneFeature) return;

    let plots = AgriData.findPlotsByZone(zoneName);
    if (!plots || plots.length === 0) {
      const norm = (zoneName || '').toLowerCase().trim();
      plots = (AgriData.getPlots() || []).filter(p => (p.xu_dong || '').toLowerCase().trim().includes(norm));
    }
    if (!plots || plots.length === 0) return;

    const geom = zoneFeature.geometry;
    const coords = geom.type === 'MultiPolygon' ? geom.coordinates[0][0] : geom.coordinates[0];
    if (!Array.isArray(coords) || coords.length === 0) return;

    let minLng = Infinity, maxLng = -Infinity, minLat = Infinity, maxLat = -Infinity;
    coords.forEach(c => {
      if (c[0] < minLng) minLng = c[0];
      if (c[0] > maxLng) maxLng = c[0];
      if (c[1] < minLat) minLat = c[1];
      if (c[1] > maxLat) maxLat = c[1];
    });

    const widthLng = maxLng - minLng;
    const heightLat = maxLat - minLat;
    const N = plots.length;

    const cols = Math.max(1, Math.ceil(Math.sqrt(N * (widthLng / (heightLat * 1.35)))));
    const rows = Math.max(1, Math.ceil(N / cols));
    const cellW = widthLng / cols;
    const cellH = heightLat / rows;

    plots.forEach((p, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);

      const pMinLng = minLng + col * cellW + cellW * 0.04;
      const pMaxLng = minLng + (col + 1) * cellW - cellW * 0.04;
      const pMinLat = maxLat - (row + 1) * cellH + cellH * 0.04;
      const pMaxLat = maxLat - row * cellH - cellH * 0.04;

      const hasRealCoords = p.lat != null && p.lng != null &&
        isFinite(Number(p.lat)) && isFinite(Number(p.lng)) &&
        Math.abs(Number(p.lat)) > 0.1 && Math.abs(Number(p.lng)) > 0.1;

      const centerLat = hasRealCoords ? Number(p.lat) : (pMinLat + pMaxLat) / 2;
      const centerLng = hasRealCoords ? Number(p.lng) : (pMinLng + pMaxLng) / 2;

      const parcelPolyCoords = [
        [pMinLat, pMinLng],
        [pMinLat, pMaxLng],
        [pMaxLat, pMaxLng],
        [pMaxLat, pMinLng]
      ];

      const isRented = Boolean(p.is_rented);

      // Farmer Name & Parcel Badge Marker (Chỉ hiển thị icon nhỏ, hover để xem tên hộ SX)
      const badgeHtml = `
        <div class="parcel-name-badge ${isRented ? 'rented' : 'owner'}" title="Thửa #${p.stt}: ${p.ho_sx} (${p.tong_dt}m²)">
          <span class="p-icon">🌾</span>
          <div class="p-info-reveal">
            <span class="p-stt">#${p.stt}</span>
            <span class="p-name">${p.ho_sx || 'Hộ SX'}</span>
            <span class="p-area">${p.tong_dt || 0}m²</span>
          </div>
        </div>
      `;

      const badgeIcon = L.divIcon({
        className: 'parcel-div-marker',
        html: badgeHtml,
        iconSize: [22, 22],
        iconAnchor: [11, 11]
      });

      const badgeMarker = L.marker([centerLat, centerLng], { icon: badgeIcon });

      // Rich Popup Card for parcel
      const popupHtml = `
        <div class="parcel-popup-card">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; border-bottom: 1px solid var(--border-color, #e2e8f0); padding-bottom: 4px;">
            <span style="font-size: 11px; font-weight: 800; color: #059669; text-transform: uppercase;">🌾 THỬA #${p.stt} • ${p.xu_dong}</span>
            <span class="badge ${isRented ? 'badge-warning' : 'badge-emerald'}" style="font-size: 10px; padding: 2px 5px;">${isRented ? 'Đất Thuê / Tích Tụ' : 'Đất Chính Chủ'}</span>
          </div>
          <div style="font-size: 13px; font-weight: 800; color: #0f172a; margin-bottom: 2px;">
            👨‍🌾 Hộ Sản Xuất: ${p.ho_sx}
          </div>
          <div style="font-size: 11px; color: #64748b; margin-bottom: 6px;">
            🏠 Chủ ruộng gốc: <strong>${p.chu_ruong}</strong> (${p.dia_chi || 'Xã Hòa Tiến'})
          </div>
          <div style="background: rgba(16, 185, 129, 0.08); border-radius: 6px; padding: 6px 8px; margin-bottom: 8px; font-size: 11px; display: grid; grid-template-columns: 1fr 1fr; gap: 4px;">
            <div>📐 Diện tích: <strong>${p.tong_dt} m²</strong></div>
            <div>🌾 Sào T.Bộ: <strong>${(p.tong_dt / 500).toFixed(1)} sào</strong></div>
            <div>🏷️ Quỹ 1 (5%): <strong>${p.quy_1 || 0} m²</strong></div>
            <div>🏷️ Quỹ 2: <strong>${p.quy_2 || 0} m²</strong></div>
          </div>
          <div style="display: flex; gap: 4px; flex-wrap: wrap;">
            <button class="btn btn-sm btn-emerald" style="flex: 1; padding: 5px 6px; font-size: 11px; font-weight: 700;" onclick="App.switchTab('tab-purchasing'); if(window.AgriPurchasing) AgriPurchasing.openNewSessionModalWithPlot('${p.id}');">
              ⚖️ Cân Lúa
            </button>
            <button class="btn btn-sm btn-outline" style="flex: 1; padding: 5px 6px; font-size: 11px; font-weight: 700; color: #059669;" onclick="App.switchTab('tab-supplies'); if(window.AgriSupplies && AgriSupplies.selectFarmer) AgriSupplies.selectFarmer('${String(p.ho_sx || '').replace(/'/g, "\\'")}');">
              📦 Phát Vật Tư
            </button>
            ${p.dien_thoai ? `
              <a href="tel:${p.dien_thoai}" class="btn btn-sm btn-outline" style="padding: 5px 8px; font-size: 11px; color: #0284c7; text-decoration: none; display: inline-flex; align-items: center; gap: 2px;">
                📞 Gọi
              </a>
            ` : ''}
          </div>
        </div>
      `;

      badgeMarker.bindPopup(popupHtml, { maxWidth: 280 });
      this.parcelsLayer.addLayer(badgeMarker);
    });
  },

  toggleParcelLabels(show) {
    this.showParcelLabels = show;
    if (!show) {
      if (this.parcelsLayer) this.parcelsLayer.clearLayers();
    } else if (this.selectedFeature) {
      this.renderParcelsForZone(this.selectedFeature.properties.name, this.selectedFeature);
    }
    this.scheduleUserStateSync(true);
  },

  flyToZone(zoneName) {
    if (!this.geoJsonLayer || !zoneName) return;

    let targetLayer = null;
    let targetFeature = null;

    this.geoJsonLayer.eachLayer(layer => {
      if (layer.feature && layer.feature.properties.name.toLowerCase().trim() === zoneName.toLowerCase().trim()) {
        targetLayer = layer;
        targetFeature = layer.feature;
      }
    });

    if (targetLayer && targetFeature) {
      this.selectZone(targetFeature, targetLayer);
    }
  },

  // =========================================================================
  // 1.5. LANDMARKS & PERMANENT LABELS & GOOGLE MAPS NAVIGATION
  // =========================================================================

  renderLandmarks() {
    if (!this.landmarksLayer) return;
    this.landmarksLayer.clearLayers();

    if (!this.showLandmarks) return;

    this.landmarks.forEach(lm => {
      const iconHtml = `
        <div class="custom-landmark-pin" style="--pin-color: ${lm.color};">
          <div class="pin-pulse"></div>
          <div class="pin-badge">
            <i data-lucide="${lm.icon || 'map-pin'}"></i>
          </div>
          <span class="pin-label">${lm.name}</span>
        </div>
      `;

      const customIcon = L.divIcon({
        className: 'landmark-div-icon',
        html: iconHtml,
        iconSize: [140, 48],
        iconAnchor: [70, 36],
        popupAnchor: [0, -36]
      });

      const marker = L.marker([lm.lat, lm.lng], { icon: customIcon });

      const popupContent = `
        <div style="font-family: inherit; min-width: 230px; padding: 4px;">
          <div style="font-size: 11px; font-weight: 700; color: ${lm.color}; text-transform: uppercase; margin-bottom: 2px;">
            📍 MỐC ĐỊNH VỊ XÃ HÒA TIẾN
          </div>
          <div style="font-size: 14px; font-weight: 800; color: #1e293b; line-height: 1.3; margin-bottom: 4px;">
            ${lm.name}
          </div>
          <div style="font-size: 12px; color: #64748b; margin-bottom: 8px;">
            ${lm.desc}
          </div>
          <div style="font-size: 11px; font-family: monospace; color: #475569; background: #f1f5f9; padding: 4px 6px; border-radius: 4px; margin-bottom: 8px;">
            Tọa độ: ${lm.lat.toFixed(5)}, ${lm.lng.toFixed(5)}
          </div>
          <button onclick="AgriMap.openGoogleMapsDirections(${lm.lat}, ${lm.lng}, '${lm.name.replace(/'/g, "\\'")}')" 
                  style="width: 100%; background: linear-gradient(135deg, #1a73e8, #0d47a1); color: #fff; border: none; padding: 8px 12px; border-radius: 6px; font-size: 12px; font-weight: 700; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px; box-shadow: 0 2px 6px rgba(26,115,232,0.4);">
            <i data-lucide="navigation" style="width: 14px; height: 14px;"></i> <span>Chỉ Đường Google Maps</span>
          </button>
        </div>
      `;

      marker.bindPopup(popupContent, { maxWidth: 300 });
      this.landmarksLayer.addLayer(marker);
    });

    if (window.lucide) lucide.createIcons();
  },

  toggleLandmarksLayer(show) {
    this.showLandmarks = show;
    this.renderLandmarks();
    this.scheduleUserStateSync(true);
  },

  renderZoneLabels() {
    if (!this.zoneLabelsLayer) return;
    this.zoneLabelsLayer.clearLayers();

    if (!this.showZoneLabels) return;

    const geoData = AgriData.getGeoJSON();
    if (!geoData || !geoData.features) return;

    geoData.features.forEach(f => {
      const name = f.properties.name;
      if (!name) return;

      // Calculate centroid
      let lat = 0, lng = 0, count = 0;
      const coords = f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates[0][0] : f.geometry.coordinates[0];
      if (Array.isArray(coords)) {
        coords.forEach(c => {
          lng += c[0];
          lat += c[1];
          count++;
        });
      }
      if (count > 0) {
        lat /= count;
        lng /= count;

        const labelIcon = L.divIcon({
          className: 'zone-name-tag',
          html: `<span>${name}</span>`,
          iconSize: [90, 22],
          iconAnchor: [45, 11]
        });

        const labelMarker = L.marker([lat, lng], {
          icon: labelIcon,
          interactive: false
        });

        this.zoneLabelsLayer.addLayer(labelMarker);
      }
    });
  },

  toggleZoneLabels(show) {
    this.showZoneLabels = show;
    this.renderZoneLabels();
    this.scheduleUserStateSync(true);
  },

  openGoogleMapsDirections(lat, lng, name = '') {
    if (!lat || !lng) return;
    const url = `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=driving`;
    window.open(url, '_blank');
  },

  navigateToCurrentZone() {
    if (!this.selectedLayer && !this.selectedFeature) {
      alert('Vui lòng chạm chọn một Xứ đồng hoặc Thửa ruộng trên bản đồ để chỉ đường.');
      return;
    }
    const center = this.selectedLayer ? this.selectedLayer.getBounds().getCenter() : null;
    if (center) {
      const name = this.selectedFeature?.properties?.name || 'Vùng sản xuất Hòa Tiến';
      this.openGoogleMapsDirections(center.lat, center.lng, name);
    }
  },

  copyCurrentZoneCoords() {
    if (!this.selectedLayer) {
      alert('Vui lòng chọn một Xứ đồng để lấy tọa độ.');
      return;
    }
    const center = this.selectedLayer.getBounds().getCenter();
    const coordText = `${center.lat.toFixed(6)}, ${center.lng.toFixed(6)}`;
    
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(coordText);
    } else {
      const ta = document.createElement('textarea');
      ta.value = coordText;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }

    if (window.AgriSync && AgriSync.showLiveToast) {
      AgriSync.showLiveToast(`📋 Đã sao chép tọa độ GPS tâm vùng: ${coordText}`);
    } else {
      alert(`Đã sao chép tọa độ GPS: ${coordText}`);
    }
  },

  openGoogleEarthCurrentZone() {
    if (!this.selectedLayer) return;
    const center = this.selectedLayer.getBounds().getCenter();
    const url = `https://earth.google.com/web/@${center.lat},${center.lng},20a,500d,35y,0h,0t,0r`;
    window.open(url, '_blank');
  },

  // =========================================================================
  // 2. MODERN FLOATING POPUP / DRAWER & ZONE DETAILS
  // =========================================================================

  showBottomSheet(props) {
    const sheet = document.getElementById('map-bottom-sheet');
    if (!sheet) return;

    this.currentZoneProps = props;

    // Header info & Clean location text (remove 'nan')
    const titleEl = document.getElementById('sheet-title');
    const subEl = document.getElementById('sheet-subtitle');
    if (titleEl) titleEl.textContent = props.name ? `🌾 Xứ Đồng: ${props.name}` : '🌾 Xứ Đồng';

    let toClean = '';
    if (props.to_list) {
      const parts = String(props.to_list)
        .split(',')
        .map(s => s.trim())
        .filter(s => s && s.toLowerCase() !== 'nan' && s.toLowerCase() !== 'undefined' && s.toLowerCase() !== 'null');
      if (parts.length > 0) {
        toClean = parts.map(p => p.startsWith('Tổ') ? p : `Tổ ${p}`).join(', ');
      }
    }
    if (subEl) subEl.textContent = toClean ? `📍 Địa bàn: ${toClean}` : '📍 Địa bàn: Xã Hòa Tiến';
    
    // KPI Cards
    const statArea = document.getElementById('sheet-stat-area');
    const statPlots = document.getElementById('sheet-stat-plots');
    const statFarmers = document.getElementById('sheet-stat-farmers');
    const statFunds = document.getElementById('sheet-stat-funds');

    const dtHa = props.dt_ha || (props.tong_dt ? (parseFloat(props.tong_dt) / 10000).toFixed(2) : '0');
    if (statArea) statArea.innerHTML = `${AgriData.formatArea(props.tong_dt)} <span class="kpi-unit-sub">(${dtHa} ha)</span>`;
    if (statPlots) statPlots.textContent = `${props.so_thua || 0} thửa`;
    if (statFarmers) statFarmers.textContent = `${props.so_ho || 0} hộ`;
    if (statFunds) statFunds.textContent = `Q1: ${AgriData.formatArea(props.quy_1)} | Q2: ${AgriData.formatArea(props.quy_2)}`;

    // Land Fund Ratio Progress Bar
    const totalArea = (parseFloat(props.tong_dt) || 1);
    const q1 = parseFloat(props.quy_1) || 0;
    const q2 = parseFloat(props.quy_2) || 0;
    const pctQ1 = Math.min(100, Math.max(0, Math.round((q1 / totalArea) * 100)));
    const pctQ2 = Math.min(100, Math.max(0, Math.round((q2 / totalArea) * 100)));

    const barQ1 = document.getElementById('sheet-bar-quy1');
    const barQ2 = document.getElementById('sheet-bar-quy2');
    const txtQ1 = document.getElementById('sheet-pct-quy1');
    const txtQ2 = document.getElementById('sheet-pct-quy2');

    if (barQ1) barQ1.style.width = `${pctQ1}%`;
    if (barQ2) barQ2.style.width = `${pctQ2}%`;
    if (txtQ1) txtQ1.textContent = `${pctQ1}% (${AgriData.formatArea(q1)})`;
    if (txtQ2) txtQ2.textContent = `${pctQ2}% (${AgriData.formatArea(q2)})`;

    // Fetch and render plots for this zone
    this.currentZonePlots = AgriData.findPlotsByZone(props.name);
    
    // Setup search input & clear button
    const searchInput = document.getElementById('sheet-search-farmer');
    const searchClear = document.getElementById('sheet-search-clear');
    if (searchInput) {
      searchInput.value = '';
      if (searchClear) searchClear.style.display = 'none';
      searchInput.oninput = (e) => {
        const val = e.target.value;
        if (searchClear) searchClear.style.display = val ? 'flex' : 'none';
        this.renderSheetFarmers(val);
      };
    }
    if (searchClear) {
      searchClear.onclick = () => {
        if (searchInput) {
          searchInput.value = '';
          searchClear.style.display = 'none';
          searchInput.focus();
          this.renderSheetFarmers('');
        }
      };
    }

    this.renderSheetFarmers('');

    // Toggle 1-tap quick boundary edit button based on RBAC permission
    const quickEditBtn = document.getElementById('sheet-quick-boundary-btn');
    if (quickEditBtn) {
      const canEditMap = window.AgriAuth ? AgriAuth.canEdit('map') : true;
      quickEditBtn.style.display = canEditMap ? 'inline-flex' : 'none';
    }

    sheet.classList.add('open');
    if (window.lucide) lucide.createIcons();
  },

  renderSheetFarmers(searchQuery = '') {
    const listEl = document.getElementById('sheet-plots-list');
    const badgeEl = document.getElementById('sheet-farmers-count-badge');
    if (!listEl) return;

    const query = searchQuery.toLowerCase().trim();
    let plots = this.currentZonePlots || [];

    if (query) {
      plots = plots.filter(p => 
        (p.ho_sx && p.ho_sx.toLowerCase().includes(query)) ||
        (p.chu_ruong && p.chu_ruong.toLowerCase().includes(query)) ||
        (p.stt && String(p.stt).toLowerCase().includes(query)) ||
        (p.dia_chi && p.dia_chi.toLowerCase().includes(query))
      );
    }

    if (plots.length === 0) {
      listEl.innerHTML = `
        <div class="sheet-empty-state">
          <i data-lucide="search-x" class="empty-icon"></i>
          <p class="empty-title">${query ? 'Không tìm thấy kết quả phù hợp' : 'Chưa có dữ liệu thửa ruộng'}</p>
          <p class="empty-desc">${query ? `Không tìm thấy hộ hoặc số thửa nào khớp với "${searchQuery}"` : 'Vùng này hiện chưa có thông tin chi tiết từng thửa.'}</p>
        </div>
      `;
      if (badgeEl) badgeEl.textContent = '0 hộ (0 thửa)';
      if (window.lucide) lucide.createIcons();
      return;
    }

    // Group by farmer
    const farmerMap = new Map();
    plots.forEach(p => {
      const farmerName = p.ho_sx ? p.ho_sx.trim() : 'Chưa rõ';
      if (!farmerMap.has(farmerName)) {
        farmerMap.set(farmerName, {
          name: farmerName,
          dia_chi: p.dia_chi || '',
          dien_thoai: p.dien_thoai || '',
          plots: [],
          totalArea: 0
        });
      }
      const f = farmerMap.get(farmerName);
      f.plots.push(p);
      f.totalArea += (parseFloat(p.tong_dt) || 0);
    });

    const farmersList = Array.from(farmerMap.values());
    if (badgeEl) badgeEl.textContent = `${farmersList.length} hộ (${plots.length} thửa)`;

    listEl.innerHTML = farmersList.map((f, fIdx) => {
      const phoneHtml = f.dien_thoai 
        ? `<a href="tel:${f.dien_thoai}" class="farmer-call-link" title="Bấm để gọi ${f.dien_thoai}"><i data-lucide="phone"></i> <span>${f.dien_thoai}</span></a>`
        : '';

      return `
        <div class="farmer-group-card">
          <div class="farmer-card-topbar">
            <div class="farmer-identity">
              <span class="farmer-avatar">👨‍🌾</span>
              <div class="farmer-name-box">
                <span class="farmer-name">${f.name}</span>
                <div class="farmer-meta-inline">
                  ${phoneHtml}
                  <span class="farmer-plots-counter">(${f.plots.length} thửa)</span>
                </div>
              </div>
            </div>
            <div class="farmer-area-badge">
              <strong class="area-number">${AgriData.formatArea(f.totalArea)}</strong>
            </div>
          </div>
          
          <div class="farmer-plots-container">
            ${f.plots.map(p => {
              const isRented = p.is_rented || (p.ho_sx && p.chu_ruong && p.ho_sx.trim().toLowerCase() !== p.chu_ruong.trim().toLowerCase());
              const loaiDat = p.quy_2 > 0 ? 'Quỹ 2' : (p.quy_khac > 0 ? 'Khác' : 'Quỹ 1');
              const loaiDatClass = p.quy_2 > 0 ? 'fund-q2' : (p.quy_khac > 0 ? 'fund-other' : 'fund-q1');
              
              const tenantBadge = isRented
                ? `<span class="plot-tenant-pill" title="Chủ đất gốc: ${p.chu_ruong}"><i data-lucide="refresh-cw"></i> <span>Chủ khác: ${p.chu_ruong}</span></span>`
                : '';

              const sttClean = String(p.stt || 'Thửa').replace(/thửa\s*/i, '');

              return `
                <div class="plot-row-item">
                  <div class="plot-left-group">
                    <span class="plot-num-badge" title="Số thứ tự thửa">#${sttClean}</span>
                    <span class="plot-fund-tag ${loaiDatClass}">${loaiDat}</span>
                    ${tenantBadge}
                  </div>
                  <div class="plot-right-group">
                    <strong class="plot-area-val">${AgriData.formatArea(p.tong_dt)}</strong>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
    }).join('');

    if (window.lucide) lucide.createIcons();
  },

  closeBottomSheet(skipSync = false) {
    const sheet = document.getElementById('map-bottom-sheet');
    if (sheet) sheet.classList.remove('open');
    if (this.geoJsonLayer) {
      this.geoJsonLayer.eachLayer(l => this.geoJsonLayer.resetStyle(l));
    }
    if (this.parcelsLayer) {
      this.parcelsLayer.clearLayers();
    }
    this.selectedFeature = null;
    this.selectedLayer = null;
    if (!skipSync) {
      this.scheduleUserStateSync(false);
    }
  },

  // =========================================================================
  // 3. NATIVE SPATIAL DRAWING & EDITING ENGINE (NO EXTERNAL PLUGIN REQUIRED)
  // =========================================================================

  startDrawPolygon() {
    this.cancelDrawing();
    this.drawMode = 'polygon';
    this.closeBottomSheet();
    
    this.showDrawGuide('Chạm / Click các điểm trên bản đồ để vẽ ranh giới bờ ruộng. Bấm nút [Hoàn thành] khi vẽ xong.');
  },

  startMeasureArea() {
    this.cancelDrawing();
    this.drawMode = 'measure_area';
    this.closeBottomSheet();

    this.showDrawGuide('Chạm các điểm trên bản đồ để đo diện tích vùng tự do. Bấm nút [Hoàn thành] khi đo xong.');
  },

  startMeasureDistance() {
    this.cancelDrawing();
    this.drawMode = 'measure_distance';
    this.closeBottomSheet();

    this.showDrawGuide('Chạm các điểm dọc bờ mương / đường nội đồng để đo chiều dài (m).');
  },

  setupMapClickEvents() {
    this.map.on('click', (e) => {
      if (!this.drawMode) return;

      const latlng = e.latlng;
      this.drawPoints.push([latlng.lat, latlng.lng]);

      // Marker color based on mode
      const markerColor = this.drawMode === 'measure_area' ? '#3b82f6' : (this.drawMode === 'measure_distance' ? '#f59e0b' : '#059669');

      // Add vertex marker
      const marker = L.circleMarker(latlng, {
        radius: 6,
        color: '#ffffff',
        fillColor: markerColor,
        fillOpacity: 1,
        weight: 2
      }).addTo(this.map);
      this.drawMarkers.push(marker);

      // Draw polyline or polygon
      if (this.drawMode === 'polygon') {
        if (this.tempPolygon) this.map.removeLayer(this.tempPolygon);
        if (this.drawPoints.length >= 2) {
          this.tempPolygon = L.polygon(this.drawPoints, {
            color: '#059669',
            fillColor: '#10b981',
            fillOpacity: 0.4,
            weight: 2,
            dashArray: '3'
          }).addTo(this.map);
        }

        // Calculate live area if >= 3 points
        let areaText = '';
        if (this.drawPoints.length >= 3) {
          const areaM2 = this.calculateAreaM2(this.drawPoints);
          areaText = ` | Diện tích: <strong>${AgriData.formatArea(areaM2)}</strong>`;
        }
        this.updateDrawGuide(`Đã vẽ ${this.drawPoints.length} điểm${areaText}`);
      } else if (this.drawMode === 'measure_area') {
        if (this.tempPolygon) this.map.removeLayer(this.tempPolygon);
        if (this.drawPoints.length >= 2) {
          this.tempPolygon = L.polygon(this.drawPoints, {
            color: '#2563eb',
            fillColor: '#3b82f6',
            fillOpacity: 0.35,
            weight: 2,
            dashArray: '4'
          }).addTo(this.map);
        }

        // Calculate live area
        if (this.drawPoints.length >= 3) {
          const areaM2 = this.calculateAreaM2(this.drawPoints);
          const sao = (areaM2 / 500).toFixed(1); // 1 sào Trung Bộ = 500m2
          const ha = (areaM2 / 10000).toFixed(2);
          this.updateDrawGuide(`📐 Diện tích: <strong>${Number(areaM2).toLocaleString('vi-VN')} m²</strong> (~<strong>${sao} sào</strong> | <strong>${ha} ha</strong>) | Đã chấm ${this.drawPoints.length} điểm`);
        } else {
          this.updateDrawGuide(`Đã chấm ${this.drawPoints.length} điểm. Cần ít nhất 3 điểm để tính diện tích.`);
        }
      } else if (this.drawMode === 'measure_distance') {
        if (this.tempPolyline) this.map.removeLayer(this.tempPolyline);
        if (this.drawPoints.length >= 2) {
          this.tempPolyline = L.polyline(this.drawPoints, {
            color: '#f59e0b',
            weight: 3
          }).addTo(this.map);

          const distanceM = this.calculateDistanceM(this.drawPoints);
          this.updateDrawGuide(`Chiều dài đo đạc: <strong>${Math.round(distanceM)} mét</strong> (${(distanceM/1000).toFixed(2)} km)`);
        }
      }
    });
  },

  finishDrawing() {
    if (this.drawMode === 'polygon') {
      if (this.drawPoints.length < 3) {
        alert('Vui lòng chấm ít nhất 3 điểm để tạo thành một đa giác khép kín.');
        return;
      }

      const areaM2 = this.calculateAreaM2(this.drawPoints);
      const points = [...this.drawPoints];
      
      // Clean up drawing overlays
      this.clearDrawingOverlays();
      this.drawMode = null;
      this.hideDrawGuide();

      // Check if we are redrawing an existing zone
      if (this.isRedrawingZone) {
        this.isRedrawingZone = false;
        this.currentZoneCoords = points.map(p => [Number(p[0].toFixed(6)), Number(p[1].toFixed(6))]);
        const areaInput = document.getElementById('zone-edit-area');
        if (areaInput) areaInput.value = areaM2;
        
        this.renderZoneCoordsTable();
        const modal = document.getElementById('modal-zone-edit');
        if (modal) modal.classList.add('open');

        if (window.AgriSync && AgriSync.showLiveToast) {
          AgriSync.showLiveToast(`✅ Đã vẽ lại ranh giới mới: ${AgriData.formatArea(areaM2)} (${points.length} đỉnh)`);
        }
      } else {
        // Open Modal to create new zone
        this.openCreateZoneModal(points, areaM2);
      }
    } else if (this.drawMode === 'vertex_edit') {
      this.finishVisualVertexEditing();
    } else if (this.drawMode === 'measure_area') {
      if (this.drawPoints.length >= 3) {
        const areaM2 = this.calculateAreaM2(this.drawPoints);
        const sao = (areaM2 / 500).toFixed(1);
        const ha = (areaM2 / 10000).toFixed(2);

        alert(`📐 KẾT QUẢ ĐO DIỆN TÍCH:\n- Mét vuông: ${Number(areaM2).toLocaleString('vi-VN')} m²\n- Quy đổi sào Trung Bộ: ~${sao} sào (500m²/sào)\n- Quy đổi Hecta: ~${ha} ha`);
      }
      this.cancelDrawing();
    } else if (this.drawMode === 'measure_distance') {
      if (this.drawPoints.length >= 2) {
        const distanceM = this.calculateDistanceM(this.drawPoints);
        alert(`📏 KẾT QUẢ ĐO CHIỀU DÀI:\n- Chiều dài: ${Math.round(distanceM)} mét (~${(distanceM/1000).toFixed(2)} km)`);
      }
      this.cancelDrawing();
    }
  },

  cancelDrawing() {
    if (this.drawMode === 'vertex_edit') {
      this.cancelVisualVertexEditing();
      return;
    }
    this.isRedrawingZone = false;
    this.clearDrawingOverlays();
    this.drawMode = null;
    this.hideDrawGuide();
  },

  clearDrawingOverlays() {
    this.drawMarkers.forEach(m => this.map.removeLayer(m));
    this.drawMarkers = [];
    if (Array.isArray(this.midpointMarkers)) {
      this.midpointMarkers.forEach(m => { try { this.map.removeLayer(m); } catch (e) {} });
      this.midpointMarkers = [];
    }
    this.drawPoints = [];
    if (this.tempPolygon) { this.map.removeLayer(this.tempPolygon); this.tempPolygon = null; }
    if (this.tempPolyline) { this.map.removeLayer(this.tempPolyline); this.tempPolyline = null; }
    const undoBtn = document.getElementById('btn-draw-undo');
    const gpsBtn = document.getElementById('btn-draw-gps');
    if (undoBtn) undoBtn.style.display = 'none';
    if (gpsBtn) gpsBtn.style.display = 'none';
  },

  pushVertexHistory() {
    if (!Array.isArray(this.currentZoneCoords)) return;
    if (!Array.isArray(this.vertexHistory)) this.vertexHistory = [];
    this.vertexHistory.push(this.currentZoneCoords.map(pt => [pt[0], pt[1]]));
    if (this.vertexHistory.length > 30) this.vertexHistory.shift();
  },

  undoLastDrawAction() {
    if (this.drawMode === 'vertex_edit') {
      if (!Array.isArray(this.vertexHistory) || this.vertexHistory.length === 0) return;
      this.currentZoneCoords = this.vertexHistory.pop();
      if (this.tempPolygon) this.tempPolygon.setLatLngs(this.currentZoneCoords);
      this.renderVertexHandles();
      const areaM2 = this.calculateAreaM2(this.currentZoneCoords);
      this.updateDrawGuide(`↩️ Đã hoàn tác | DT: <strong>${Number(areaM2).toLocaleString('vi-VN')} m²</strong> (${this.currentZoneCoords.length} đỉnh)`);
      return;
    }
    if (Array.isArray(this.drawPoints) && this.drawPoints.length > 0) {
      this.drawPoints.pop();
      const lastMarker = this.drawMarkers.pop();
      if (lastMarker && this.map) {
        try { this.map.removeLayer(lastMarker); } catch (e) {}
      }
      if (this.tempPolygon) { try { this.map.removeLayer(this.tempPolygon); } catch (e) {} this.tempPolygon = null; }
      if (this.tempPolyline) { try { this.map.removeLayer(this.tempPolyline); } catch (e) {} this.tempPolyline = null; }
      if (this.drawPoints.length >= 3 && (this.drawMode === 'polygon' || this.drawMode === 'measure_area')) {
        this.tempPolygon = L.polygon(this.drawPoints, { color: '#059669', fillColor: '#10b981', fillOpacity: 0.35, weight: 3 }).addTo(this.map);
      } else if (this.drawPoints.length >= 2) {
        this.tempPolyline = L.polyline(this.drawPoints, { color: '#f59e0b', weight: 3 }).addTo(this.map);
      }
      this.updateDrawGuide(`↩️ Đã hoàn tác — còn <strong>${this.drawPoints.length}</strong> điểm.`);
    }
  },

  addGpsPointInDrawMode() {
    if (!navigator.geolocation) {
      alert('Thiết bị không hỗ trợ định vị GPS.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        if (this.drawMode === 'vertex_edit' && Array.isArray(this.currentZoneCoords)) {
          this.pushVertexHistory();
          this.currentZoneCoords.push([lat, lng]);
          if (this.tempPolygon) this.tempPolygon.setLatLngs(this.currentZoneCoords);
          this.renderVertexHandles();
          if (this.map) this.map.panTo([lat, lng]);
          const areaM2 = this.calculateAreaM2(this.currentZoneCoords);
          this.updateDrawGuide(`📍 Đã chốt đỉnh GPS (${lat}, ${lng}) | DT: <strong>${Number(areaM2).toLocaleString('vi-VN')} m²</strong>`);
        } else if (this.drawMode === 'polygon' || this.drawMode === 'measure_area' || this.drawMode === 'measure_distance') {
          this.drawPoints.push([lat, lng]);
          if (this.map) this.map.panTo([lat, lng]);
          this.updateDrawGuide(`📍 Đã chốt điểm GPS #${this.drawPoints.length}: ${lat}, ${lng}`);
        }
      },
      () => alert('Không lấy được vị trí GPS hiện tại.'),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  },

  startQuickBoundaryEdit() {
    if (window.AgriAuth && !AgriAuth.canEdit('map')) {
      alert('Tài khoản của bạn chỉ có quyền XEM Bản đồ GIS.');
      return;
    }
    if (!this.selectedFeature) {
      alert('Vui lòng chạm chọn 1 xứ đồng trên bản đồ trước.');
      return;
    }
    const feat = this.selectedFeature;
    const geom = feat.geometry || {};
    const rawCoords = geom.type === 'MultiPolygon'
      ? (geom.coordinates?.[0]?.[0] || [])
      : (geom.coordinates?.[0] || []);
    if (!Array.isArray(rawCoords) || rawCoords.length < 3) {
      alert('Vùng này chưa có đủ tọa độ để nắn chỉnh nhanh.');
      return;
    }
    // Convert [lng, lat] closed ring -> open [lat, lng] list
    const openCoords = rawCoords.map(c => [Number(c[1].toFixed(6)), Number(c[0].toFixed(6))]);
    if (openCoords.length > 3) {
      const first = openCoords[0];
      const last = openCoords[openCoords.length - 1];
      if (Math.abs(first[0] - last[0]) < 1e-7 && Math.abs(first[1] - last[1]) < 1e-7) {
        openCoords.pop();
      }
    }
    this.activeFeature = feat;
    this.originalQuickCoords = openCoords.map(pt => [pt[0], pt[1]]);
    this.currentZoneCoords = openCoords.map(pt => [pt[0], pt[1]]);
    this.currentZonePlots = (typeof AgriData !== 'undefined' && AgriData.findPlotsByZone)
      ? AgriData.findPlotsByZone(feat.properties.name)
      : [];
    this.vertexHistory = [];
    this.quickVertexEditMode = true;
    this.closeDock();
    this.startVisualVertexEditing();
  },

  // =========================================================================
  // 3.5. INTERACTIVE VISUAL VERTEX DRAG & DROP EDITING (ON-MAP BOUNDARY EDITOR)
  // =========================================================================

  startVisualVertexEditing() {
    if (!this.currentZoneCoords || this.currentZoneCoords.length < 3) {
      alert('Vùng hiện tại chưa có đủ điểm tọa độ để kéo chỉnh. Hãy dùng tính năng [✍️ Vẽ Lại Vùng Này].');
      return;
    }

    // Temporarily hide modal
    const modal = document.getElementById('modal-zone-edit');
    if (modal) modal.classList.remove('open');
    this.closeBottomSheet(true);

    this.clearDrawingOverlays();
    this.drawMode = 'vertex_edit';

    // Show field tools inside draw banner
    const undoBtn = document.getElementById('btn-draw-undo');
    const gpsBtn = document.getElementById('btn-draw-gps');
    if (undoBtn) undoBtn.style.display = 'inline-flex';
    if (gpsBtn) gpsBtn.style.display = 'inline-flex';

    // Create temporary editable polygon
    this.tempPolygon = L.polygon(this.currentZoneCoords, {
      color: '#f59e0b',
      fillColor: '#fde047',
      fillOpacity: 0.45,
      weight: 3,
      dashArray: '6, 6'
    }).addTo(this.map);

    // Zoom to fit zone boundary
    this.map.fitBounds(this.tempPolygon.getBounds(), { padding: [80, 80], maxZoom: 18 });

    // Create Draggable Vertex Handles & '+' Midpoint Insertion Handles
    this.renderVertexHandles();

    const areaM2 = this.calculateAreaM2(this.currentZoneCoords);
    const ha = (areaM2 / 10000).toFixed(2);
    this.showDrawGuide(`🖐️ <strong>Kéo đỉnh</strong> để chỉnh bờ ruộng • Bấm <strong>+</strong> để thêm đỉnh | DT: <strong>${Number(areaM2).toLocaleString('vi-VN')} m²</strong> (${ha} ha)`);
  },

  renderVertexHandles() {
    // Clear old vertex & midpoint markers
    this.drawMarkers.forEach(m => this.map.removeLayer(m));
    this.drawMarkers = [];
    if (Array.isArray(this.midpointMarkers)) {
      this.midpointMarkers.forEach(m => { try { this.map.removeLayer(m); } catch (e) {} });
    }
    this.midpointMarkers = [];

    const total = this.currentZoneCoords.length;
    this.currentZoneCoords.forEach((pt, idx) => {
      // Custom Draggable Handle Icon
      const handleHtml = `
        <div class="vertex-drag-handle" title="Kéo để chỉnh mốc #${idx+1} (Chạm để xóa)">
          <span class="vertex-index">${idx+1}</span>
        </div>
      `;

      const customIcon = L.divIcon({
        className: 'vertex-div-icon',
        html: handleHtml,
        iconSize: [28, 28],
        iconAnchor: [14, 14]
      });

      const marker = L.marker([pt[0], pt[1]], {
        draggable: true,
        icon: customIcon,
        zIndexOffset: 1000
      }).addTo(this.map);

      marker.on('dragstart', () => {
        this.pushVertexHistory();
      });

      // Drag event to update coordinates dynamically
      marker.on('drag', (e) => {
        const latlng = e.target.getLatLng();
        this.currentZoneCoords[idx] = [Number(latlng.lat.toFixed(6)), Number(latlng.lng.toFixed(6))];
        
        // Update polygon in real-time
        if (this.tempPolygon) {
          this.tempPolygon.setLatLngs(this.currentZoneCoords);
        }

        // Calculate and display live area
        const areaM2 = this.calculateAreaM2(this.currentZoneCoords);
        const ha = (areaM2 / 10000).toFixed(2);
        const sao = (areaM2 / 500).toFixed(1);
        this.updateDrawGuide(`🖐️ Đang kéo mốc <strong>#${idx+1}</strong> | DT: <strong>${Number(areaM2).toLocaleString('vi-VN')} m²</strong> (~<strong>${sao} sào</strong> | <strong>${ha} ha</strong>)`);
      });

      // Dragend event
      marker.on('dragend', () => {
        this.renderVertexHandles();
        this.renderZoneCoordsTable();
        const areaM2 = this.calculateAreaM2(this.currentZoneCoords);
        const areaInput = document.getElementById('zone-edit-area');
        if (areaInput) areaInput.value = areaM2;
      });

      // Click to delete point if > 3 points
      marker.on('click', () => {
        if (this.currentZoneCoords.length <= 3) {
          alert('Ranh giới cần tối thiểu 3 điểm chốt để tạo thành đa giác khép kín!');
          return;
        }
        if (confirm(`Bạn có muốn xóa điểm chốt #${idx+1} này không?`)) {
          this.pushVertexHistory();
          this.currentZoneCoords.splice(idx, 1);
          if (this.tempPolygon) this.tempPolygon.setLatLngs(this.currentZoneCoords);
          this.renderVertexHandles();
          this.renderZoneCoordsTable();
          const areaM2 = this.calculateAreaM2(this.currentZoneCoords);
          const areaInput = document.getElementById('zone-edit-area');
          if (areaInput) areaInput.value = areaM2;
        }
      });

      this.drawMarkers.push(marker);

      // Midpoint '+' marker between vertex idx and next vertex
      if (total >= 3 && typeof L.divIcon === 'function') {
        const nextPt = this.currentZoneCoords[(idx + 1) % total];
        const midLat = Number(((pt[0] + nextPt[0]) / 2).toFixed(6));
        const midLng = Number(((pt[1] + nextPt[1]) / 2).toFixed(6));
        const midIcon = L.divIcon({
          className: 'vertex-midpoint-icon',
          html: `<div class="vertex-midpoint-handle" title="Thêm đỉnh mới vào giữa cạnh #${idx+1}-#${((idx+1)%total)+1}">+</div>`,
          iconSize: [18, 18],
          iconAnchor: [9, 9]
        });
        const midMarker = L.marker([midLat, midLng], {
          icon: midIcon,
          zIndexOffset: 900
        }).addTo(this.map);
        midMarker.on('click', () => {
          this.pushVertexHistory();
          this.currentZoneCoords.splice(idx + 1, 0, [midLat, midLng]);
          if (this.tempPolygon) this.tempPolygon.setLatLngs(this.currentZoneCoords);
          this.renderVertexHandles();
          this.renderZoneCoordsTable();
          const areaM2 = this.calculateAreaM2(this.currentZoneCoords);
          this.updateDrawGuide(`➕ Đã thêm đỉnh mới (<strong>${this.currentZoneCoords.length}</strong> đỉnh) | DT: <strong>${Number(areaM2).toLocaleString('vi-VN')} m²</strong>`);
        });
        this.midpointMarkers.push(midMarker);
      }
    });
  },

  finishVisualVertexEditing() {
    const areaM2 = this.calculateAreaM2(this.currentZoneCoords);
    const areaInput = document.getElementById('zone-edit-area');
    if (areaInput) areaInput.value = areaM2;

    this.clearDrawingOverlays();
    this.drawMode = null;
    this.hideDrawGuide();

    if (this.quickVertexEditMode && this.activeFeature) {
      this.quickVertexEditMode = false;
      const geoCoords = this.currentZoneCoords.map(p => [p[1], p[0]]);
      geoCoords.push([geoCoords[0][0], geoCoords[0][1]]);
      this.activeFeature.geometry = { type: 'Polygon', coordinates: [geoCoords] };
      if (!this.activeFeature.properties) this.activeFeature.properties = {};
      if (areaM2 > 0) {
        this.activeFeature.properties.tong_dt = areaM2;
        this.activeFeature.properties.dt_ha = Number((areaM2 / 10000).toFixed(2));
      }
      const zoneName = this.activeFeature.properties.name;
      if (typeof AgriData !== 'undefined' && typeof AgriData.syncAndPersist === 'function') {
        AgriData.syncAndPersist(AgriData.getGeoJSON(), zoneName, this.currentZonePlots || []);
      }
      this.refreshFromDataStore();
      this.vertexHistory = [];
      this.originalQuickCoords = null;
      if (window.AgriSync && typeof AgriSync.showLiveToast === 'function') {
        AgriSync.showLiveToast(`✅ Đã lưu ranh giới "${zoneName}" (${AgriData.formatArea(areaM2)}) và đồng bộ lên đám mây!`);
      }
      return;
    }

    this.renderZoneCoordsTable();
    const modal = document.getElementById('modal-zone-edit');
    if (modal) modal.classList.add('open');

    if (window.AgriSync && AgriSync.showLiveToast) {
      AgriSync.showLiveToast(`✅ Đã nắn chỉnh ranh giới thành công: ${AgriData.formatArea(areaM2)}`);
    }
  },

  cancelVisualVertexEditing() {
    this.clearDrawingOverlays();
    this.drawMode = null;
    this.hideDrawGuide();

    if (this.quickVertexEditMode) {
      this.quickVertexEditMode = false;
      if (Array.isArray(this.originalQuickCoords)) {
        this.currentZoneCoords = this.originalQuickCoords;
      }
      this.originalQuickCoords = null;
      this.vertexHistory = [];
      return;
    }

    const modal = document.getElementById('modal-zone-edit');
    if (modal) modal.classList.add('open');
  },

  startRedrawCurrentZone() {
    // Hide modal and activate redraw mode
    const modal = document.getElementById('modal-zone-edit');
    if (modal) modal.classList.remove('open');
    this.closeBottomSheet();

    this.isRedrawingZone = true;
    this.startDrawPolygon();
    this.showDrawGuide('✍️ <strong>Chấm các điểm mới trên ảnh vệ tinh</strong> để vẽ lại ranh giới vùng này. Bấm [Hoàn thành] khi xong.');
  },

  addGpsVertexToZone() {
    if (!navigator.geolocation) {
      alert('Thiết bị không hỗ trợ GPS.');
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const accuracy = Math.round(pos.coords.accuracy);

        this.currentZoneCoords.push([lat, lng]);
        this.renderZoneCoordsTable();

        const areaM2 = this.calculateAreaM2(this.currentZoneCoords);
        const areaInput = document.getElementById('zone-edit-area');
        if (areaInput) areaInput.value = areaM2;

        if (this.drawMode === 'vertex_edit') {
          if (this.tempPolygon) this.tempPolygon.setLatLngs(this.currentZoneCoords);
          this.renderVertexHandles();
        }

        if (window.AgriSync && AgriSync.showLiveToast) {
          AgriSync.showLiveToast(`🎯 Đã thêm đỉnh GPS thực địa: ${lat}, ${lng} (±${accuracy}m)`);
        } else {
          alert(`Đã thêm đỉnh GPS: ${lat}, ${lng} (Độ chính xác: ±${accuracy}m)`);
        }
      },
      (err) => {
        alert('Không thể lấy vị trí GPS. Vui lòng kiểm tra quyền vị trí trên thiết bị.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  },

  // =========================================================================
  // 3.6. SMART BATCH COORDINATE PASTE & PARSER (GOOGLE MAPS / GPS / EXCEL)
  // =========================================================================

  openPasteCoordsModal() {
    const modal = document.getElementById('modal-paste-coords');
    const textarea = document.getElementById('paste-coords-textarea');
    const msg = document.getElementById('paste-coords-preview-msg');
    if (!modal) return;

    if (textarea) textarea.value = '';
    if (msg) msg.textContent = '';

    modal.classList.add('open');
    if (textarea) setTimeout(() => textarea.focus(), 150);
    if (window.lucide) lucide.createIcons();
  },

  closePasteCoordsModal() {
    const modal = document.getElementById('modal-paste-coords');
    if (modal) modal.classList.remove('open');
  },

  parseCoordinatesFromText(rawText) {
    if (!rawText || typeof rawText !== 'string') return [];

    const text = rawText.trim();
    const resultPoints = [];

    // Pattern 1: Tìm các cặp số thập phân cách nhau bởi dấu phẩy, khoảng trắng hoặc tab
    // Ví dụ: 15.9602, 108.205668 hoặc 15.9602 108.205668
    const regexPair = /([+-]?\d+(?:\.\d+)?)[,\s\t]+([+-]?\d+(?:\.\d+)?)/g;
    let match;

    const matchedNumbers = [];
    // Tìm tất cả các số thực trong chuỗi
    const regexFloat = /[+-]?\d+\.\d+/g;
    let numMatch;
    while ((numMatch = regexFloat.exec(text)) !== null) {
      matchedNumbers.push(parseFloat(numMatch[0]));
    }

    if (matchedNumbers.length >= 6 && matchedNumbers.length % 2 === 0) {
      // Ghép cặp từng 2 số
      for (let i = 0; i < matchedNumbers.length; i += 2) {
        let n1 = matchedNumbers[i];
        let n2 = matchedNumbers[i + 1];

        let lat, lng;
        // Nhận diện thông minh: Vĩ độ VN trong dải [8.0, 24.0], Kinh độ VN trong dải [102.0, 115.0]
        if (n1 >= 8.0 && n1 <= 24.0 && n2 >= 102.0 && n2 <= 115.0) {
          lat = n1;
          lng = n2;
        } else if (n2 >= 8.0 && n2 <= 24.0 && n1 >= 102.0 && n1 <= 115.0) {
          lat = n2;
          lng = n1;
        } else {
          lat = n1;
          lng = n2;
        }
        resultPoints.push([Number(lat.toFixed(6)), Number(lng.toFixed(6))]);
      }
    } else {
      // Thử phân tích theo từng dòng
      const lines = text.split(/[\r\n]+/);
      for (const line of lines) {
        const lineFloats = [];
        let m;
        const re = /[+-]?\d+(?:\.\d+)?/g;
        while ((m = re.exec(line)) !== null) {
          lineFloats.push(parseFloat(m[0]));
        }
        if (lineFloats.length >= 2) {
          let lat = lineFloats[0];
          let lng = lineFloats[1];
          if (lat >= 100 && lng <= 30) {
            // Đảo lại nếu bị lộn
            lat = lineFloats[1];
            lng = lineFloats[0];
          }
          resultPoints.push([Number(lat.toFixed(6)), Number(lng.toFixed(6))]);
        }
      }
    }

    // Loại bỏ điểm lặp lại liên tiếp
    const uniquePoints = [];
    resultPoints.forEach((pt, idx) => {
      if (idx === 0) {
        uniquePoints.push(pt);
      } else {
        const prev = uniquePoints[uniquePoints.length - 1];
        if (Math.abs(prev[0] - pt[0]) > 0.000001 || Math.abs(prev[1] - pt[1]) > 0.000001) {
          uniquePoints.push(pt);
        }
      }
    });

    // Nếu điểm cuối trùng điểm đầu (khép kín), bỏ điểm cuối để render form chuẩn
    if (uniquePoints.length > 3) {
      const first = uniquePoints[0];
      const last = uniquePoints[uniquePoints.length - 1];
      if (Math.abs(first[0] - last[0]) < 0.000001 && Math.abs(first[1] - last[1]) < 0.000001) {
        uniquePoints.pop();
      }
    }

    return uniquePoints;
  },

  applyPastedCoords() {
    const textarea = document.getElementById('paste-coords-textarea');
    if (!textarea || !textarea.value.trim()) {
      alert('Vui lòng dán văn bản chứa tọa độ vào ô trước khi áp dụng.');
      return;
    }

    const raw = textarea.value.trim();
    const parsedPoints = this.parseCoordinatesFromText(raw);

    if (parsedPoints.length < 3) {
      alert(`⚠️ Hệ thống chỉ nhận diện được ${parsedPoints.length} điểm tọa độ hợp lệ. Cần tối thiểu 3 điểm tọa độ để tạo thành một vùng sản xuất khép kín.\n\nVui lòng kiểm tra lại văn bản copy từ Google Maps.`);
      return;
    }

    // Gán danh sách tọa độ mới
    this.currentZoneCoords = parsedPoints;
    const areaM2 = this.calculateAreaM2(this.currentZoneCoords);
    const ha = (areaM2 / 10000).toFixed(2);
    const sao = (areaM2 / 500).toFixed(1);

    const areaInput = document.getElementById('zone-edit-area');
    if (areaInput) areaInput.value = areaM2;

    this.renderZoneCoordsTable();
    this.closePasteCoordsModal();

    // Nếu đang ở chế độ chỉnh sửa đỉnh, cập nhật lên đa giác
    if (this.drawMode === 'vertex_edit') {
      if (this.tempPolygon) this.tempPolygon.setLatLngs(this.currentZoneCoords);
      this.renderVertexHandles();
      this.map.fitBounds(this.tempPolygon.getBounds(), { padding: [60, 60] });
    }

    if (window.AgriSync && AgriSync.showLiveToast) {
      AgriSync.showLiveToast(`✅ Đã nạp thành công ${parsedPoints.length} điểm tọa độ! Diện tích: ${Number(areaM2).toLocaleString('vi-VN')} m² (~${sao} sào)`);
    } else {
      alert(`✅ Đã nạp thành công ${parsedPoints.length} điểm tọa độ từ Maps!\n- Diện tích tính toán: ${Number(areaM2).toLocaleString('vi-VN')} m² (~${sao} sào | ${ha} ha)`);
    }
  },

  copyAllZoneCoords() {
    if (!this.currentZoneCoords || this.currentZoneCoords.length === 0) {
      alert('Chưa có danh sách tọa độ để sao chép.');
      return;
    }

    const textToCopy = this.currentZoneCoords.map((pt, idx) => `${pt[0].toFixed(6)}, ${pt[1].toFixed(6)}`).join('\n');

    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(textToCopy);
    } else {
      const ta = document.createElement('textarea');
      ta.value = textToCopy;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }

    if (window.AgriSync && AgriSync.showLiveToast) {
      AgriSync.showLiveToast(`📄 Đã sao chép toàn bộ ${this.currentZoneCoords.length} điểm tọa độ của vùng vào Clipboard!`);
    } else {
      alert(`Đã sao chép ${this.currentZoneCoords.length} điểm tọa độ của vùng vào bộ nhớ tạm! Bạn có thể dán sang Google Maps / Zalo / Excel.`);
    }
  },

  calculateAreaM2(points) {
    if (points.length < 3) return 0;
    try {
      // GeoJSON expects [lon, lat]
      const coords = points.map(p => [p[1], p[0]]);
      coords.push(coords[0]); // close polygon
      const poly = {
        type: 'Feature',
        geometry: { type: 'Polygon', coordinates: [coords] },
        properties: {}
      };
      if (window.turf) {
        return Math.round(turf.area(poly));
      }
    } catch (e) {
      console.warn(e);
    }
    return 1000;
  },

  calculateDistanceM(points) {
    let total = 0;
    for (let i = 0; i < points.length - 1; i++) {
      total += L.latLng(points[i]).distanceTo(L.latLng(points[i+1]));
    }
    return total;
  },

  showDrawGuide(text) {
    const banner = document.getElementById('map-draw-banner');
    const txtEl = document.getElementById('draw-banner-text');
    if (banner && txtEl) {
      txtEl.innerHTML = text;
      banner.style.display = 'flex';
    }
  },

  updateDrawGuide(html) {
    const txtEl = document.getElementById('draw-banner-text');
    if (txtEl) txtEl.innerHTML = html;
  },

  hideDrawGuide() {
    const banner = document.getElementById('map-draw-banner');
    if (banner) banner.style.display = 'none';
  },

  // =========================================================================
  // 4. COMPREHENSIVE MODALS & ZONE/PLOT ATTRIBUTE CRUD
  // =========================================================================

  openCreateZoneModal(points, areaM2) {
    if (window.AgriAuth && !AgriAuth.canEdit('map')) {
      alert('Tài khoản của bạn chỉ có quyền XEM Bản đồ GIS. Không thể thêm mới vùng sản xuất!');
      return;
    }
    const modal = document.getElementById('modal-zone-edit');
    if (!modal) return;

    this.activeFeature = null;
    this.pendingNewPoints = points;
    this.currentZoneCoords = points ? points.map(p => [Number(p[0].toFixed(6)), Number(p[1].toFixed(6))]) : [];
    this.currentZonePlots = [];

    document.getElementById('zone-modal-title').textContent = '🌾 Thêm Mới Vùng Sản Xuất (Xứ Đồng)';
    document.getElementById('zone-edit-id').value = '';
    const nowStr = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
    document.getElementById('zone-edit-name').value = `Xứ Đồng Mới (${nowStr})`;
    document.getElementById('zone-edit-to').value = 'Tổ 1';
    document.getElementById('zone-edit-area').value = areaM2 || this.calculateAreaM2(this.currentZoneCoords) || 1000;

    const btnDelete = document.getElementById('btn-delete-zone-modal');
    if (btnDelete) btnDelete.style.display = 'none';

    this.closePlotSubform();
    this.renderZoneCoordsTable();
    this.renderZonePlotsTable();

    modal.classList.add('open');
    if (window.lucide) lucide.createIcons();
  },

  openEditZoneModal(feature) {
    if (window.AgriAuth && !AgriAuth.canEdit('map')) {
      alert('Tài khoản của bạn chỉ có quyền XEM Bản đồ GIS. Không thể chỉnh sửa vùng sản xuất!');
      return;
    }
    if (!feature) feature = this.selectedFeature;
    if (!feature) return;

    this.activeFeature = feature;
    this.pendingNewPoints = null;

    const props = feature.properties;
    const modal = document.getElementById('modal-zone-edit');
    if (!modal) return;

    document.getElementById('zone-modal-title').textContent = `✏️ Quản Lý Vùng: ${props.name}`;
    document.getElementById('zone-edit-id').value = feature.id || props.name;
    document.getElementById('zone-edit-name').value = props.name || '';
    document.getElementById('zone-edit-to').value = props.to_list ? props.to_list.split(',')[0].trim() : 'Tổ 1';
    document.getElementById('zone-edit-area').value = props.tong_dt || 0;

    // Extract coordinates
    if (feature.geometry && feature.geometry.coordinates && feature.geometry.coordinates[0]) {
      const raw = feature.geometry.coordinates[0];
      // Exclude last closing point if same as first
      const uniqueCoords = (raw.length > 3 && raw[0][0] === raw[raw.length - 1][0] && raw[0][1] === raw[raw.length - 1][1])
        ? raw.slice(0, -1)
        : raw;
      this.currentZoneCoords = uniqueCoords.map(c => [Number(c[1].toFixed(6)), Number(c[0].toFixed(6))]);
    } else {
      this.currentZoneCoords = [];
    }

    // Extract plots for this zone
    const existingPlots = AgriData.findPlotsByZone(props.name);
    this.currentZonePlots = JSON.parse(JSON.stringify(existingPlots));

    // If no plots exist yet, generate 1 default plot from zone properties
    if (this.currentZonePlots.length === 0 && props.tong_dt) {
      this.currentZonePlots.push({
        id: `plot_${Date.now()}_1`,
        stt: 'Thửa 1',
        xu_dong: props.name,
        ho_sx: 'Hộ canh tác 1',
        chu_ruong: 'Chủ quyền đất',
        is_rented: false,
        loai_dat: 'quy1',
        quy_1: props.quy_1 || props.tong_dt || 1000,
        quy_2: props.quy_2 || 0,
        quy_khac: 0,
        tong_dt: props.tong_dt || 1000,
        dia_chi: props.to_list || 'Tổ 1',
        dien_thoai: '',
        coords: this.currentZoneCoords.length > 0 ? this.currentZoneCoords[0] : null
      });
    }

    const btnDelete = document.getElementById('btn-delete-zone-modal');
    if (btnDelete) btnDelete.style.display = 'inline-flex';

    this.closePlotSubform();
    this.renderZoneCoordsTable();
    this.renderZonePlotsTable();

    modal.classList.add('open');
    if (window.lucide) lucide.createIcons();
  },

  // -------------------------------------------------------------------------
  // Coordinate Editor Methods
  // -------------------------------------------------------------------------

  renderZoneCoordsTable() {
    const tbody = document.getElementById('zone-coords-tbody');
    const countLabel = document.getElementById('coords-count-label');
    if (countLabel) countLabel.textContent = `${this.currentZoneCoords.length} điểm`;

    if (!tbody) return;

    if (this.currentZoneCoords.length === 0) {
      tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; color:var(--text-muted); padding:10px;">Chưa có điểm tọa độ. Hãy bấm [Thêm Điểm Tọa Độ] hoặc vẽ trên bản đồ.</td></tr>';
      return;
    }

    tbody.innerHTML = this.currentZoneCoords.map((pt, idx) => `
      <tr style="border-bottom: 1px solid var(--border-subtle);">
        <td style="font-weight: 700; text-align: center; color: var(--primary); padding: 4px;">#${idx + 1}</td>
        <td style="padding: 4px;">
          <input type="number" step="0.000001" value="${pt[0]}" 
            onchange="AgriMap.updateCoordinatePoint(${idx}, 0, this.value)" 
            style="width:100%; padding:4px 6px; font-size:0.78rem; border-radius:4px; border:1px solid var(--border-color); background:var(--bg-app); color:var(--text-main);">
        </td>
        <td style="padding: 4px;">
          <input type="number" step="0.000001" value="${pt[1]}" 
            onchange="AgriMap.updateCoordinatePoint(${idx}, 1, this.value)" 
            style="width:100%; padding:4px 6px; font-size:0.78rem; border-radius:4px; border:1px solid var(--border-color); background:var(--bg-app); color:var(--text-main);">
        </td>
        <td style="text-align: center; padding: 4px;">
          <button type="button" class="btn btn-sm btn-outline" style="color: #ef4444; padding: 2px 6px;" 
            onclick="AgriMap.deleteCoordinatePoint(${idx})" title="Xóa điểm này">
            <i data-lucide="trash-2" style="width:14px; height:14px;"></i>
          </button>
        </td>
      </tr>
    `).join('');

    // Re-calculate polygon area
    if (this.currentZoneCoords.length >= 3) {
      const area = this.calculateAreaM2(this.currentZoneCoords);
      const areaInput = document.getElementById('zone-edit-area');
      if (areaInput && (!areaInput.value || areaInput.value == 0 || areaInput.value == 1000)) {
        areaInput.value = area;
      }
    }

    if (window.lucide) lucide.createIcons();
  },

  addCoordinatePoint() {
    if (this.currentZoneCoords.length > 0) {
      const last = this.currentZoneCoords[this.currentZoneCoords.length - 1];
      // Add slight offset (~10m)
      this.currentZoneCoords.push([Number((last[0] + 0.0001).toFixed(6)), Number((last[1] + 0.0001).toFixed(6))]);
    } else {
      const center = this.map.getCenter();
      this.currentZoneCoords.push([Number(center.lat.toFixed(6)), Number(center.lng.toFixed(6))]);
    }
    this.renderZoneCoordsTable();
  },

  deleteCoordinatePoint(idx) {
    if (this.currentZoneCoords.length <= 3) {
      alert('Vùng ranh giới cần tối thiểu 3 điểm tọa độ để tạo thành một đa giác khép kín!');
      return;
    }
    this.currentZoneCoords.splice(idx, 1);
    this.renderZoneCoordsTable();
  },

  updateCoordinatePoint(idx, coordIdx, value) {
    const val = parseFloat(value);
    if (!isNaN(val)) {
      this.currentZoneCoords[idx][coordIdx] = Number(val.toFixed(6));
      if (this.currentZoneCoords.length >= 3) {
        const area = this.calculateAreaM2(this.currentZoneCoords);
        const areaInput = document.getElementById('zone-edit-area');
        if (areaInput) areaInput.value = area;
      }
    }
  },

  // -------------------------------------------------------------------------
  // Plot Sub-Form & Table Management
  // -------------------------------------------------------------------------

  renderZonePlotsTable() {
    const tbody = document.getElementById('zone-plots-tbody');
    if (!tbody) return;

    if (this.currentZonePlots.length === 0) {
      tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; color:var(--text-muted); padding:16px;">Chưa có thửa ruộng nào trong vùng. Hãy bấm nút <strong>[➕ Thêm Mới Thửa]</strong> ở trên.</td></tr>';
      return;
    }

    tbody.innerHTML = this.currentZonePlots.map((p, idx) => {
      const isRented = p.is_rented || (p.ho_sx && p.chu_ruong && p.ho_sx.trim().toLowerCase() !== p.chu_ruong.trim().toLowerCase());
      const badgeTenant = isRented
        ? `<span class="badge badge-amber" style="font-size:0.7rem;">Chủ khác: ${p.chu_ruong}</span>`
        : `<span class="badge badge-emerald" style="font-size:0.7rem;">Chính chủ</span>`;

      const loaiDatLabel = p.loai_dat === 'quy2' ? '<span style="color:#3b82f6; font-weight:600;">Quỹ 2</span>' 
        : (p.loai_dat === 'khac' ? '<span style="color:#8b5cf6; font-weight:600;">Khác</span>' : '<span style="color:#059669; font-weight:600;">Quỹ 1</span>');

      const coordsDisplay = p.coords && Array.isArray(p.coords)
        ? `<span title="Tọa độ: ${p.coords[0]}, ${p.coords[1]}" style="color:#059669; font-size:0.74rem;">📍 ${p.coords[0].toFixed(4)}, ${p.coords[1].toFixed(4)}</span>`
        : `<span style="color:var(--text-muted); font-size:0.74rem;">Chưa có</span>`;

      return `
        <tr style="border-bottom: 1px solid var(--border-subtle);">
          <td style="padding: 6px 8px; font-weight: 700; color: var(--primary);">${p.stt || `Thửa ${idx+1}`}</td>
          <td style="padding: 6px 8px; font-weight: 600;">${p.ho_sx || 'Chưa nhập'}</td>
          <td style="padding: 6px 8px;">
            ${p.chu_ruong || p.ho_sx || 'Chưa nhập'}
            <div style="margin-top:2px;">${badgeTenant}</div>
          </td>
          <td style="padding: 6px 8px;">${loaiDatLabel}</td>
          <td style="padding: 6px 8px; font-weight: 700;">${AgriData.formatArea(p.tong_dt)}</td>
          <td style="padding: 6px 8px; font-size: 0.74rem; color: var(--text-muted);">
            <div>${p.dia_chi || 'Tổ --'}</div>
            <div>${p.dien_thoai || ''}</div>
          </td>
          <td style="padding: 6px 8px;">${coordsDisplay}</td>
          <td style="padding: 6px 8px; text-align: center; white-space: nowrap;">
            <button type="button" class="btn btn-sm btn-outline" style="padding: 2px 6px; margin-right: 4px;" 
              onclick="AgriMap.editPlotInZone(${idx})" title="Sửa thửa này">
              <i data-lucide="edit-2" style="width:13px; height:13px;"></i>
            </button>
            <button type="button" class="btn btn-sm btn-outline" style="color: #ef4444; padding: 2px 6px;" 
              onclick="AgriMap.deletePlotInZone(${idx})" title="Xóa thửa này">
              <i data-lucide="trash-2" style="width:13px; height:13px;"></i>
            </button>
          </td>
        </tr>
      `;
    }).join('');

    if (window.lucide) lucide.createIcons();
  },

  openAddPlotForm() {
    const subform = document.getElementById('subform-plot');
    if (!subform) return;

    document.getElementById('subform-plot-title').textContent = '➕ Thêm Thửa Ruộng Mới Vào Vùng';
    document.getElementById('plot-sub-index').value = '-1';
    document.getElementById('plot-sub-stt').value = `Thửa ${this.currentZonePlots.length + 1}`;
    document.getElementById('plot-sub-ho-sx').value = '';
    document.getElementById('plot-sub-chu-ruong').value = '';
    document.getElementById('plot-sub-tong-dt').value = '';
    document.getElementById('plot-sub-loai-dat').value = 'quy1';
    document.getElementById('plot-sub-dia-chi').value = document.getElementById('zone-edit-to').value || 'Tổ 1';
    document.getElementById('plot-sub-dien-thoai').value = '';

    // Default coordinates to zone centroid
    if (this.currentZoneCoords.length > 0) {
      document.getElementById('plot-sub-coords').value = `${this.currentZoneCoords[0][0]}, ${this.currentZoneCoords[0][1]}`;
    } else {
      document.getElementById('plot-sub-coords').value = '';
    }

    subform.style.display = 'block';
    subform.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  },

  editPlotInZone(idx) {
    const plot = this.currentZonePlots[idx];
    if (!plot) return;

    const subform = document.getElementById('subform-plot');
    if (!subform) return;

    document.getElementById('subform-plot-title').textContent = `✏️ Chỉnh Sửa: ${plot.stt || `Thửa #${idx+1}`}`;
    document.getElementById('plot-sub-index').value = idx;
    document.getElementById('plot-sub-stt').value = plot.stt || `Thửa ${idx+1}`;
    document.getElementById('plot-sub-ho-sx').value = plot.ho_sx || '';
    document.getElementById('plot-sub-chu-ruong').value = plot.chu_ruong || plot.ho_sx || '';
    document.getElementById('plot-sub-tong-dt').value = plot.tong_dt || '';
    
    let loaiDat = 'quy1';
    if (plot.quy_2 > 0) loaiDat = 'quy2';
    else if (plot.quy_khac > 0) loaiDat = 'khac';
    else if (plot.loai_dat) loaiDat = plot.loai_dat;
    document.getElementById('plot-sub-loai-dat').value = loaiDat;

    document.getElementById('plot-sub-dia-chi').value = plot.dia_chi || document.getElementById('zone-edit-to').value;
    document.getElementById('plot-sub-dien-thoai').value = plot.dien_thoai || '';

    if (plot.coords && Array.isArray(plot.coords)) {
      document.getElementById('plot-sub-coords').value = `${plot.coords[0]}, ${plot.coords[1]}`;
    } else {
      document.getElementById('plot-sub-coords').value = '';
    }

    subform.style.display = 'block';
    subform.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  },

  deletePlotInZone(idx) {
    const plot = this.currentZonePlots[idx];
    if (!plot) return;
    if (!confirm(`Bạn có chắc chắn muốn xóa "${plot.stt || 'thửa này'}" (${plot.ho_sx || ''})?`)) return;

    this.currentZonePlots.splice(idx, 1);
    this.renderZonePlotsTable();
  },

  closePlotSubform() {
    const subform = document.getElementById('subform-plot');
    if (subform) subform.style.display = 'none';
  },

  pickPlotLocationOnMap() {
    if (this.currentZoneCoords.length > 0) {
      // Pick first point or average centroid
      const pt = this.currentZoneCoords[0];
      document.getElementById('plot-sub-coords').value = `${pt[0]}, ${pt[1]}`;
      alert(`📍 Đã gán vị trí tâm thửa theo tọa độ vùng: [${pt[0]}, ${pt[1]}]`);
    } else {
      const center = this.map.getCenter();
      document.getElementById('plot-sub-coords').value = `${Number(center.lat.toFixed(6))}, ${Number(center.lng.toFixed(6))}`;
      alert(`📍 Đã gán vị trí theo tâm bản đồ: [${Number(center.lat.toFixed(6))}, ${Number(center.lng.toFixed(6))}]`);
    }
  },

  clearPlotLocation() {
    document.getElementById('plot-sub-coords').value = '';
  },

  savePlotFromSubform() {
    const stt = document.getElementById('plot-sub-stt').value.trim();
    const hoSx = document.getElementById('plot-sub-ho-sx').value.trim();
    const chuRuong = document.getElementById('plot-sub-chu-ruong').value.trim() || hoSx;
    const area = parseFloat(document.getElementById('plot-sub-tong-dt').value) || 0;
    const loaiDat = document.getElementById('plot-sub-loai-dat').value;
    const diaChi = document.getElementById('plot-sub-dia-chi').value.trim();
    const phone = document.getElementById('plot-sub-dien-thoai').value.trim();
    const coordsStr = document.getElementById('plot-sub-coords').value.trim();

    if (!stt) {
      alert('Vui lòng nhập Số thửa (ví dụ: Thửa 1, Lô A...).');
      return;
    }
    if (!hoSx) {
      alert('Vui lòng nhập Tên Hộ Sản Xuất (người trực tiếp canh tác).');
      return;
    }
    if (area <= 0) {
      alert('Vui lòng nhập Diện tích thửa (> 0 m²).');
      return;
    }

    let parsedCoords = null;
    if (coordsStr) {
      const parts = coordsStr.split(',').map(s => parseFloat(s.trim()));
      if (parts.length >= 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
        parsedCoords = [parts[0], parts[1]];
      }
    }

    const isRented = hoSx.toLowerCase() !== chuRuong.toLowerCase();
    const quy1 = loaiDat === 'quy1' ? area : 0;
    const quy2 = loaiDat === 'quy2' ? area : 0;
    const quyKhac = loaiDat === 'khac' ? area : 0;

    const plotObj = {
      stt: stt,
      ho_sx: hoSx,
      chu_ruong: chuRuong,
      is_rented: isRented,
      loai_dat: loaiDat,
      quy_1: quy1,
      quy_2: quy2,
      quy_khac: quyKhac,
      tong_dt: area,
      dia_chi: diaChi,
      dien_thoai: phone,
      coords: parsedCoords,
      xu_dong: document.getElementById('zone-edit-name').value.trim()
    };

    const idx = parseInt(document.getElementById('plot-sub-index').value);
    if (idx >= 0 && idx < this.currentZonePlots.length) {
      // Update existing
      plotObj.id = this.currentZonePlots[idx].id || `plot_${Date.now()}_${idx}`;
      this.currentZonePlots[idx] = plotObj;
    } else {
      // Add new
      plotObj.id = `plot_${Date.now()}_${this.currentZonePlots.length + 1}`;
      this.currentZonePlots.push(plotObj);
    }

    this.closePlotSubform();
    this.renderZonePlotsTable();
  },

  // -------------------------------------------------------------------------
  // Master Save & Delete with Full Database Sync
  // -------------------------------------------------------------------------

  saveZoneModal() {
    if (window.AgriAuth && !AgriAuth.canEdit('map')) {
      alert('Tài khoản của bạn chỉ có quyền XEM Bản đồ GIS. Không thể lưu thay đổi!');
      return;
    }
    const name = document.getElementById('zone-edit-name').value.trim();
    const to = document.getElementById('zone-edit-to').value.trim();
    let area = parseFloat(document.getElementById('zone-edit-area').value) || 0;

    if (!name) {
      alert('Vui lòng nhập tên Xứ Đồng / Vùng Sản Xuất.');
      return;
    }

    if (this.currentZoneCoords.length < 3) {
      alert('Vùng sản xuất cần ít nhất 3 điểm tọa độ để tạo thành đa giác ranh giới khép kín!');
      return;
    }

    // Close polygon loop
    const geoCoords = this.currentZoneCoords.map(p => [p[1], p[0]]); // [lon, lat]
    geoCoords.push([geoCoords[0][0], geoCoords[0][1]]); // close ring

    // Calculate total Quỹ 1 & Quỹ 2 from plots
    const totalQuy1 = this.currentZonePlots.reduce((sum, p) => sum + (parseFloat(p.quy_1) || 0), 0);
    const totalQuy2 = this.currentZonePlots.reduce((sum, p) => sum + (parseFloat(p.quy_2) || 0), 0);
    const totalPlotsArea = this.currentZonePlots.reduce((sum, p) => sum + (parseFloat(p.tong_dt) || 0), 0);

    if (area <= 0) {
      area = totalPlotsArea > 0 ? totalPlotsArea : this.calculateAreaM2(this.currentZoneCoords);
    }

    // Unique farmers count
    const uniqueFarmers = new Set(this.currentZonePlots.map(p => p.ho_sx ? p.ho_sx.trim().toLowerCase() : '')).size;
    const uniqueOwners = new Set(this.currentZonePlots.map(p => p.chu_ruong ? p.chu_ruong.trim().toLowerCase() : '')).size;

    // Set xu_dong name on all plots
    this.currentZonePlots.forEach(p => {
      p.xu_dong = name;
    });

    const geoData = AgriData.getGeoJSON();
    if (!geoData.features) geoData.features = [];

    if (this.activeFeature) {
      // Update existing feature
      const f = this.activeFeature;
      f.properties.name = name;
      f.properties.to_list = to;
      f.properties.tong_dt = area;
      f.properties.dt_ha = Number((area / 10000).toFixed(2));
      f.properties.quy_1 = totalQuy1 > 0 ? totalQuy1 : area;
      f.properties.quy_2 = totalQuy2;
      f.properties.so_thua = this.currentZonePlots.length || 1;
      f.properties.so_ho = uniqueFarmers || 1;
      f.properties.so_chu = uniqueOwners || 1;
      f.geometry = {
        type: "Polygon",
        coordinates: [geoCoords]
      };
    } else {
      // Create new feature
      const newFeature = {
        type: "Feature",
        id: `zone_${Date.now()}`,
        properties: {
          name: name,
          tong_dt: area,
          dt_ha: Number((area / 10000).toFixed(2)),
          quy_1: totalQuy1 > 0 ? totalQuy1 : area,
          quy_2: totalQuy2,
          so_thua: this.currentZonePlots.length || 1,
          so_ho: uniqueFarmers || 1,
          so_chu: uniqueOwners || 1,
          to_list: to
        },
        geometry: {
          type: "Polygon",
          coordinates: [geoCoords]
        }
      };
      geoData.features.unshift(newFeature);
    }

    // Sync to data store and persist
    AgriData.syncAndPersist(geoData, name, this.currentZonePlots);

    // Refresh all active views
    this.renderGeoJSON();
    if (window.AgriPlots && AgriPlots.render) AgriPlots.render();
    if (window.AgriFarmers && AgriFarmers.render) AgriFarmers.render();
    if (window.AgriAnalytics && AgriAnalytics.render) AgriAnalytics.render();

    this.closeZoneModal();
    this.closeBottomSheet();

    // Fly to saved zone
    this.flyToZone(name);

    alert(`✅ Đã lưu và đồng bộ thành công Vùng sản xuất "${name}" cùng ${this.currentZonePlots.length} thửa ruộng vào cơ sở dữ liệu!`);
  },

  deleteZone() {
    if (window.AgriAuth && !AgriAuth.canAdmin('map')) {
      alert('Chỉ Quản trị viên mới có quyền XÓA vùng sản xuất!');
      return;
    }
    const feat = this.activeFeature || this.selectedFeature;
    if (!feat) return;

    const name = feat.properties.name;
    if (!confirm(`⚠️ BẠN CÓ CHẮC CHẮN MUỐN XÓA:\nVùng sản xuất "${name}" và toàn bộ các thửa ruộng thuộc vùng này khỏi cơ sở dữ liệu?`)) {
      return;
    }

    AgriData.deleteZoneAndPlots(name);

    this.renderGeoJSON();
    if (window.AgriPlots && AgriPlots.render) AgriPlots.render();
    if (window.AgriFarmers && AgriFarmers.render) AgriFarmers.render();
    if (window.AgriAnalytics && AgriAnalytics.render) AgriAnalytics.render();

    this.closeZoneModal();
    this.closeBottomSheet();

    alert(`🗑️ Đã xóa hoàn toàn Vùng sản xuất "${name}" và các thửa ruộng liên quan khỏi hệ thống!`);
  },

  saveToLocalStorage() {
    const geoData = AgriData.getGeoJSON();
    if (geoData) {
      try {
        localStorage.setItem('agrigis_custom_geojson', JSON.stringify(geoData));
      } catch (e) {}
    }
  },

  closeZoneModal() {
    const modal = document.getElementById('modal-zone-edit');
    if (modal) modal.classList.remove('open');
  },

  // =========================================================================
  // 5. GPS GEOLOCATION REAL-TIME
  // =========================================================================

  locateUser() {
    if (!navigator.geolocation) {
      alert('Thiết bị của bạn không hỗ trợ GPS.');
      return;
    }

    const btn = document.getElementById('btn-dock-locate');
    if (btn) btn.classList.add('active');

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lon = pos.coords.longitude;
        const accuracy = pos.coords.accuracy;

        if (this.userMarker) this.map.removeLayer(this.userMarker);
        if (this.userAccuracyCircle) this.map.removeLayer(this.userAccuracyCircle);

        this.userMarker = L.circleMarker([lat, lon], {
          radius: 8,
          fillColor: '#3b82f6',
          color: '#ffffff',
          weight: 3,
          opacity: 1,
          fillOpacity: 1
        }).addTo(this.map).bindPopup(`<b>Vị trí thực địa của bạn</b><br>Độ chính xác: ±${Math.round(accuracy)}m`).openPopup();

        this.userAccuracyCircle = L.circle([lat, lon], {
          radius: accuracy,
          fillColor: '#3b82f6',
          fillOpacity: 0.15,
          weight: 1,
          color: '#3b82f6'
        }).addTo(this.map);

        this.map.setView([lat, lon], 17);
        if (btn) btn.classList.remove('active');
      },
      (err) => {
        alert('Không lấy được vị trí GPS. Vui lòng cho phép quyền vị trí trên trình duyệt.');
        if (btn) btn.classList.remove('active');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  },

  // =========================================================================
  // 6. BASEMAP SWITCHER
  // =========================================================================

  setBasemap(name) {
    if (!this.baseLayers[name]) return;

    Object.values(this.baseLayers).forEach(layer => {
      if (this.map.hasLayer(layer)) this.map.removeLayer(layer);
    });

    this.baseLayers[name].addTo(this.map);
    this.currentBaseLayerName = name;

    // Bring geoJson layer to front
    if (this.geoJsonLayer) {
      this.geoJsonLayer.bringToFront();
    }
    this.scheduleUserStateSync(true);
  },

  // =========================================================================
  // 7. IMPORT / EXPORT DATA ENGINE
  // =========================================================================

  exportGeoJSON() {
    const geoData = AgriData.getGeoJSON();
    if (!geoData) return;

    const str = JSON.stringify(geoData, null, 2);
    const blob = new Blob([str], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Ban_Do_Vung_San_Xuat_HoaTien_${new Date().toISOString().slice(0,10)}.geojson`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  },

  exportKML() {
    const geoData = AgriData.getGeoJSON();
    if (!geoData || !geoData.features) return;

    let kml = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>Ban Do Vung San Xuat Hoa Tien</name>
    <Style id="agriPoly">
      <LineStyle><color>ff009605</color><width>2</width></LineStyle>
      <PolyStyle><color>7f00ff00</color></PolyStyle>
    </Style>
`;

    geoData.features.forEach(f => {
      const name = f.properties.name || 'Vung';
      const area = f.properties.tong_dt || 0;
      const coords = f.geometry.coordinates[0];
      const coordStr = coords.map(c => `${c[0]},${c[1]},0`).join(' ');

      kml += `    <Placemark>
      <name>${name}</name>
      <description>Dien tich: ${area} m2 (${(area/10000).toFixed(2)} ha)</description>
      <styleUrl>#agriPoly</styleUrl>
      <Polygon>
        <outerBoundaryIs>
          <LinearRing>
            <coordinates>${coordStr}</coordinates>
          </LinearRing>
        </outerBoundaryIs>
      </Polygon>
    </Placemark>
`;
    });

    kml += `  </Document>
</kml>`;

    const blob = new Blob([kml], { type: 'application/vnd.google-earth.kml+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Ban_Do_Nong_Nghiep_HoaTien_${new Date().toISOString().slice(0,10)}.kml`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  },

  resetDefaultMap() {
    if (!confirm('Bạn có chắc muốn khôi phục lại dữ liệu bản đồ gốc ban đầu?')) return;

    localStorage.removeItem('agrigis_custom_geojson');
    if (window.AGRI_GEOJSON_DATA) {
      AgriData.geoJson = JSON.parse(JSON.stringify(window.AGRI_GEOJSON_DATA));
    }
    this.renderGeoJSON();
    this.closeBottomSheet();
    alert('Đã khôi phục dữ liệu bản đồ gốc thành công!');
  },

  // =========================================================================
  // 8. BIND ALL UI INTERACTION EVENTS & DOCK COLLAPSE CONTROLS
  // =========================================================================

  fitAllBounds() {
    if (this.geoJsonLayer && this.geoJsonLayer.getBounds && this.geoJsonLayer.getBounds().isValid()) {
      this.map.fitBounds(this.geoJsonLayer.getBounds(), { padding: [30, 30] });
    }
  },

  openDockPanel(panelName) {
    const dock = document.getElementById('map-control-dock');
    if (!dock) return;
    const isHidden = dock.classList.contains('dock-hidden');
    const activeTab = document.querySelector('.dock-tab-btn.active');
    const isSamePanel = activeTab && activeTab.dataset.panel === panelName;

    if (!isHidden && isSamePanel) {
      this.closeDock();
      return;
    }

    dock.classList.remove('dock-hidden');
    dock.classList.remove('collapsed');

    document.querySelectorAll('.dock-tab-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.panel === panelName);
    });
    document.querySelectorAll('.dock-panel-content').forEach(p => {
      p.classList.toggle('active', p.id === `dock-panel-${panelName}`);
    });
    document.querySelectorAll('.map-fab-btn[id^="btn-fab-"]').forEach(btn => {
      btn.classList.remove('active');
    });
    const fabBtn = document.getElementById(`btn-fab-${panelName}`);
    if (fabBtn) fabBtn.classList.add('active');

    if (window.lucide) lucide.createIcons();
  },

  closeDock() {
    const dock = document.getElementById('map-control-dock');
    if (dock) dock.classList.add('dock-hidden');
    document.querySelectorAll('.map-fab-btn[id^="btn-fab-"]').forEach(btn => {
      btn.classList.remove('active');
    });
  },

  toggleDockCollapse(forceOpen = null) {
    const dock = document.getElementById('map-control-dock');
    if (!dock) return;
    if (forceOpen === true) {
      dock.classList.remove('dock-hidden');
      dock.classList.remove('collapsed');
    } else if (forceOpen === false) {
      this.closeDock();
    } else if (dock.classList.contains('dock-hidden')) {
      this.openDockPanel('theme');
    } else {
      this.closeDock();
    }
  },

  performSmartSearch(rawQuery) {
    const resultsEl = document.getElementById('map-search-results');
    const clearBtn = document.getElementById('map-clear-search');
    const q = this.normalizeSearchText(rawQuery);
    if (clearBtn) clearBtn.style.display = rawQuery && rawQuery.trim() ? 'flex' : 'none';
    if (!q || q.length < 1) {
      if (resultsEl) {
        resultsEl.style.display = 'none';
        resultsEl.innerHTML = '';
      }
      return;
    }

    const geoData = (typeof AgriData !== 'undefined' && AgriData.getGeoJSON) ? AgriData.getGeoJSON() : null;
    const features = (geoData && Array.isArray(geoData.features)) ? geoData.features : [];
    const farmers = (typeof AgriData !== 'undefined' && AgriData.getFarmers) ? AgriData.getFarmers() : [];
    const plots = (typeof AgriData !== 'undefined' && AgriData.getPlots) ? AgriData.getPlots() : [];

    const matchedZones = features
      .filter(f => this.normalizeSearchText(f.properties?.name).includes(q) || this.normalizeSearchText(f.properties?.to_list).includes(q))
      .slice(0, 5);

    const matchedFarmers = farmers
      .filter(f => this.normalizeSearchText(f.name).includes(q) || this.normalizeSearchText(f.dien_thoai).includes(q))
      .slice(0, 5);

    const matchedPlots = plots
      .filter(p =>
        this.normalizeSearchText(p.stt).includes(q) ||
        this.normalizeSearchText(p.chu_ruong).includes(q) ||
        this.normalizeSearchText(p.ho_sx).includes(q)
      )
      .slice(0, 5);

    if (!resultsEl) return;

    const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    let html = '';

    if (matchedZones.length > 0) {
      html += `<div class="map-search-group-label">Xứ đồng (${matchedZones.length})</div>`;
      html += matchedZones.map(f => {
        const name = f.properties?.name || '';
        const area = f.properties?.dt_ha ? `${f.properties.dt_ha} ha` : AgriData.formatArea(f.properties?.tong_dt || 0);
        return `<button type="button" class="map-search-item" onclick="AgriMap.selectSearchResult('zone', '${esc(name)}')">
          <span class="map-search-item-main"><strong>🌾 ${esc(name)}</strong><small>${esc(f.properties?.so_thua || 0)} thửa • ${esc(area)}</small></span>
          <span class="map-search-badge zone">Xứ đồng</span>
        </button>`;
      }).join('');
    }

    if (matchedFarmers.length > 0) {
      html += `<div class="map-search-group-label">Hộ sản xuất (${matchedFarmers.length})</div>`;
      html += matchedFarmers.map(f => {
        const name = f.name || '';
        const zoneCount = Array.isArray(f.xu_dong_list) ? f.xu_dong_list.length : 0;
        return `<button type="button" class="map-search-item" onclick="AgriMap.selectSearchResult('farmer', '${esc(name)}')">
          <span class="map-search-item-main"><strong>👨‍🌾 ${esc(name)}</strong><small>${f.so_thua || 0} thửa • ${zoneCount} xứ đồng • ${AgriData.formatArea(f.tong_dt || 0)}</small></span>
          <span class="map-search-badge farmer">Hộ SX</span>
        </button>`;
      }).join('');
    }

    if (matchedPlots.length > 0) {
      html += `<div class="map-search-group-label">Thửa ruộng (${matchedPlots.length})</div>`;
      html += matchedPlots.map(p => {
        return `<button type="button" class="map-search-item" onclick="AgriMap.selectSearchResult('plot', '${esc(p.xu_dong || '')}')">
          <span class="map-search-item-main"><strong># ${esc(p.stt)} • ${esc(p.ho_sx || p.chu_ruong)}</strong><small>${esc(p.xu_dong || '')} • ${AgriData.formatArea(p.tong_dt || 0)}</small></span>
          <span class="map-search-badge plot">Thửa</span>
        </button>`;
      }).join('');
    }

    if (!html) {
      html = `<div style="padding:10px; text-align:center; font-size:0.8rem; color:var(--text-muted);">Không tìm thấy kết quả phù hợp</div>`;
    }

    resultsEl.innerHTML = html;
    resultsEl.style.display = 'block';
  },

  selectSearchResult(type, value) {
    const resultsEl = document.getElementById('map-search-results');
    if (resultsEl) resultsEl.style.display = 'none';
    if (!value) return;
    if (type === 'farmer') {
      this.highlightFarmerOnMap(value);
    } else {
      this.clearFarmerHighlight();
      this.flyToZone(value);
    }
  },

  highlightFarmerOnMap(farmerName) {
    if (!farmerName) return;
    this.highlightedFarmerName = farmerName;
    const plots = (typeof AgriData !== 'undefined' && AgriData.findPlotsByFarmer) ? (AgriData.findPlotsByFarmer(farmerName) || []) : [];
    const totalArea = plots.reduce((s, p) => s + (parseFloat(p.tong_dt) || 0), 0);
    const uniqueZones = new Set(plots.map(p => p.xu_dong).filter(Boolean));
    this.renderGeoJSON(this.currentFilterType || 'all');

    // Fit map bounds to all highlighted zones if Leaflet layer supports it
    if (this.geoJsonLayer && this.map && typeof this.geoJsonLayer.eachLayer === 'function') {
      const fZones = this.getFarmerZoneSet(farmerName);
      let combinedBounds = null;
      this.geoJsonLayer.eachLayer(layer => {
        if (layer.feature && fZones.has(this.normalizeSearchText(layer.feature.properties?.name)) && layer.getBounds) {
          const b = layer.getBounds();
          combinedBounds = combinedBounds ? combinedBounds.extend(b) : b;
        }
      });
      if (combinedBounds && combinedBounds.isValid && combinedBounds.isValid()) {
        this.map.fitBounds(combinedBounds, { maxZoom: 17, padding: [50, 50] });
      }
    }

    const banner = document.getElementById('map-farmer-highlight-banner');
    if (banner) {
      const safeName = String(farmerName).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/'/g, '&#39;');
      banner.innerHTML = `
        <div class="map-farmer-highlight-info">
          <strong>👨‍🌾 ${safeName}</strong>
          <span>${plots.length} thửa • ${uniqueZones.size} xứ đồng • ${AgriData.formatArea(totalArea)}</span>
        </div>
        <div class="map-farmer-highlight-actions">
          <button type="button" class="map-farmer-highlight-btn" onclick="App.switchTab('tab-supplies'); if(window.AgriSupplies && AgriSupplies.selectFarmer) AgriSupplies.selectFarmer('${safeName}');">📦 Phát vật tư</button>
          <button type="button" class="map-farmer-highlight-close" onclick="AgriMap.clearFarmerHighlight()" title="Tắt tô sáng">×</button>
        </div>
      `;
      banner.style.display = 'flex';
    }
  },

  clearFarmerHighlight() {
    this.highlightedFarmerName = null;
    this._cachedFarmerZoneSet = null;
    const banner = document.getElementById('map-farmer-highlight-banner');
    if (banner) {
      banner.style.display = 'none';
      banner.innerHTML = '';
    }
    this.renderGeoJSON(this.currentFilterType || 'all');
  },

  bindUIEvents() {
    // Dock Panel Tab Switcher (Auto expand if collapsed)
    document.querySelectorAll('.dock-tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        this.toggleDockCollapse(true); // Auto expand

        const tab = btn.dataset.panel;
        document.querySelectorAll('.dock-tab-btn').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.dock-panel-content').forEach(p => p.classList.remove('active'));

        btn.classList.add('active');
        const activeContent = document.getElementById(`dock-panel-${tab}`);
        if (activeContent) activeContent.classList.add('active');
      });
    });

    // Basemap switch radio
    document.querySelectorAll('input[name="basemap-radio"]').forEach(r => {
      r.addEventListener('change', (e) => {
        this.setBasemap(e.target.value);
      });
    });

    // Drawing & Measuring buttons
    document.getElementById('btn-tool-draw-polygon')?.addEventListener('click', () => this.startDrawPolygon());
    document.getElementById('btn-tool-measure-area')?.addEventListener('click', () => this.startMeasureArea());
    document.getElementById('btn-tool-measure-dist')?.addEventListener('click', () => this.startMeasureDistance());
    document.getElementById('btn-draw-finish')?.addEventListener('click', () => this.finishDrawing());
    document.getElementById('btn-draw-cancel')?.addEventListener('click', () => this.cancelDrawing());

    // GPS Locate
    document.getElementById('btn-dock-locate')?.addEventListener('click', () => this.locateUser());

    // Fit View
    document.getElementById('btn-dock-fit')?.addEventListener('click', () => this.fitAllBounds());

    // Bottom sheet close & edit
    document.getElementById('sheet-close-btn')?.addEventListener('click', () => this.closeBottomSheet());
    document.getElementById('sheet-edit-btn')?.addEventListener('click', () => {
      if (this.selectedFeature) this.openEditZoneModal(this.selectedFeature);
    });

    // Zone Modal buttons
    document.getElementById('btn-save-zone-modal')?.addEventListener('click', () => this.saveZoneModal());
    document.getElementById('btn-delete-zone-modal')?.addEventListener('click', () => this.deleteZone());

    // Export Buttons
    document.getElementById('btn-dock-export-geojson')?.addEventListener('click', () => this.exportGeoJSON());
    document.getElementById('btn-dock-export-kml')?.addEventListener('click', () => this.exportKML());
    document.getElementById('btn-dock-reset-map')?.addEventListener('click', () => this.resetDefaultMap());

    // File Import Drag & Drop
    const fileInput = document.getElementById('dock-file-input');
    fileInput?.addEventListener('change', (e) => {
      if (e.target.files && e.target.files[0]) {
        this.importFile(e.target.files[0]);
      }
    });

    // 3-in-1 Smart Search bar (debounced) + Clear button
    const searchInput = document.getElementById('map-search-input');
    const clearSearchBtn = document.getElementById('map-clear-search');
    searchInput?.addEventListener('input', (e) => {
      const val = e.target.value;
      if (this.searchDebounceTimer) clearTimeout(this.searchDebounceTimer);
      this.searchDebounceTimer = setTimeout(() => {
        this.performSmartSearch(val);
      }, 160);
    });
    clearSearchBtn?.addEventListener('click', () => {
      if (searchInput) searchInput.value = '';
      clearSearchBtn.style.display = 'none';
      const resultsEl = document.getElementById('map-search-results');
      if (resultsEl) { resultsEl.style.display = 'none'; resultsEl.innerHTML = ''; }
      this.clearFarmerHighlight();
    });

    // Filter Chips
    document.querySelectorAll('.map-chip-filters .chip').forEach(chip => {
      chip.addEventListener('click', () => {
        document.querySelectorAll('.map-chip-filters .chip').forEach(c => c.classList.remove('active'));
        chip.classList.add('active');
        this.renderGeoJSON(chip.dataset.filter);
        this.scheduleUserStateSync(true);
      });
    });
  },

  importFile(file) {
    if (!file) return;

    const fileName = file.name.toLowerCase();
    const reader = new FileReader();

    reader.onload = (e) => {
      const content = e.target.result;

      if (fileName.endsWith('.kml')) {
        // Parse KML (Google Earth)
        try {
          const geoJson = this.parseKMLToGeoJSON(content, file.name);
          if (geoJson && geoJson.features && geoJson.features.length > 0) {
            this.addImportedFeatures(geoJson.features, file.name);
          } else {
            alert('Không tìm thấy vùng hình học (Polygon/Placemark) hợp lệ trong tệp KML.');
          }
        } catch (err) {
          console.error('KML parse error:', err);
          alert('Lỗi khi đọc tệp KML: ' + err.message);
        }
      } else if (fileName.endsWith('.geojson') || fileName.endsWith('.json')) {
        // Parse GeoJSON / JSON
        try {
          const parsed = JSON.parse(content);
          if (parsed.features && parsed.features.length > 0) {
            this.addImportedFeatures(parsed.features, file.name);
          } else if (parsed.type === 'Feature') {
            this.addImportedFeatures([parsed], file.name);
          } else {
            alert('Tệp JSON không chứa danh sách Feature hợp lệ.');
          }
        } catch (err) {
          alert('Lỗi phân tích cú pháp tệp JSON: ' + err.message);
        }
      } else {
        alert('Định dạng tệp không được hỗ trợ. Vui lòng chọn tệp .kml, .geojson hoặc .json');
      }
    };

    reader.readAsText(file);
  },

  // Parse KML XML into GeoJSON FeatureCollection
  parseKMLToGeoJSON(kmlText, sourceFileName) {
    const parser = new DOMParser();
    const xml = parser.parseFromString(kmlText, 'text/xml');
    const placemarks = xml.querySelectorAll('Placemark');
    const features = [];

    placemarks.forEach((pm, idx) => {
      const name = pm.querySelector('name')?.textContent?.trim() || `Thửa KML #${idx + 1}`;
      const desc = pm.querySelector('description')?.textContent?.trim() || '';

      // 1. Check for Polygon
      const polygonEl = pm.querySelector('Polygon');
      if (polygonEl) {
        const coordsEl = polygonEl.querySelector('coordinates');
        if (coordsEl) {
          const polyCoords = this.extractCoords(coordsEl.textContent);
          if (polyCoords.length >= 3) {
            // Close loop if needed
            if (polyCoords[0][0] !== polyCoords[polyCoords.length - 1][0] || polyCoords[0][1] !== polyCoords[polyCoords.length - 1][1]) {
              polyCoords.push([polyCoords[0][0], polyCoords[0][1]]);
            }

            const feature = {
              type: "Feature",
              id: `kml_poly_${Date.now()}_${idx}`,
              properties: {
                name: name,
                description: desc,
                source: sourceFileName,
                so_thua: 1,
                so_ho: 1,
                to_list: 'Nhập từ KML'
              },
              geometry: {
                type: "Polygon",
                coordinates: [polyCoords]
              }
            };

            // Calculate area
            try {
              if (window.turf) {
                feature.properties.tong_dt = Math.round(turf.area(feature));
                feature.properties.dt_ha = Number((feature.properties.tong_dt / 10000).toFixed(2));
                feature.properties.quy_1 = feature.properties.tong_dt;
                feature.properties.quy_2 = 0;
              }
            } catch (e) {}

            features.push(feature);
            return;
          }
        }
      }

      // 2. Check for LineString
      const lineEl = pm.querySelector('LineString');
      if (lineEl) {
        const coordsEl = lineEl.querySelector('coordinates');
        if (coordsEl) {
          const lineCoords = this.extractCoords(coordsEl.textContent);
          if (lineCoords.length >= 2) {
            features.push({
              type: "Feature",
              id: `kml_line_${Date.now()}_${idx}`,
              properties: {
                name: name,
                description: desc,
                source: sourceFileName,
                so_thua: 1,
                to_list: 'Tuyến KML'
              },
              geometry: {
                type: "LineString",
                coordinates: lineCoords
              }
            });
            return;
          }
        }
      }

      // 3. Check for Point
      const pointEl = pm.querySelector('Point');
      if (pointEl) {
        const coordsEl = pointEl.querySelector('coordinates');
        if (coordsEl) {
          const ptCoords = this.extractCoords(coordsEl.textContent);
          if (ptCoords.length >= 1) {
            features.push({
              type: "Feature",
              id: `kml_pt_${Date.now()}_${idx}`,
              properties: {
                name: name,
                description: desc,
                source: sourceFileName,
                to_list: 'Điểm KML'
              },
              geometry: {
                type: "Point",
                coordinates: ptCoords[0]
              }
            });
          }
        }
      }
    });

    return {
      type: "FeatureCollection",
      features: features
    };
  },

  // Helper to extract [lon, lat] pairs from KML coordinates string
  extractCoords(coordsStr) {
    if (!coordsStr) return [];
    const rawTokens = coordsStr.trim().split(/\s+/);
    const coords = [];

    rawTokens.forEach(tok => {
      const parts = tok.split(',').map(s => parseFloat(s.trim()));
      if (parts.length >= 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
        coords.push([parts[0], parts[1]]); // [lon, lat]
      }
    });

    return coords;
  },

  // Add imported features to map store and fit view
  addImportedFeatures(newFeatures, fileName) {
    const current = AgriData.getGeoJSON();
    if (!current) return;

    if (!current.features) current.features = [];

    // Prepend new features so they appear at top
    newFeatures.forEach(f => {
      if (!f.properties) f.properties = {};
      if (!f.properties.name) f.properties.name = `Thửa nhập ${fileName}`;
      if (!f.properties.tong_dt && window.turf && f.geometry.type === 'Polygon') {
        try {
          f.properties.tong_dt = Math.round(turf.area(f));
          f.properties.dt_ha = Number((f.properties.tong_dt / 10000).toFixed(2));
          f.properties.quy_1 = f.properties.tong_dt;
          f.properties.quy_2 = 0;
        } catch (e) {}
      }
      if (!f.properties.to_list) f.properties.to_list = 'Tổ tự chọn';
      if (!f.properties.so_thua) f.properties.so_thua = 1;
      if (!f.properties.so_ho) f.properties.so_ho = 1;
    });

    current.features.unshift(...newFeatures);
    if (typeof AgriData.syncImportedZones === 'function') {
      AgriData.syncImportedZones(newFeatures);
    } else {
      this.saveToLocalStorage();
    }
    this.renderGeoJSON(this.currentFilterType || 'all');
    this.renderZoneLabels();

    // Zoom to imported features
    try {
      const tempLayer = L.geoJSON({ type: 'FeatureCollection', features: newFeatures });
      const bounds = tempLayer.getBounds();
      if (bounds.isValid()) {
        this.map.fitBounds(bounds, { maxZoom: 17, padding: [30, 30] });
      }
    } catch (e) {}

    alert(`✅ Đã nhập thành công ${newFeatures.length} đối tượng từ tệp "${fileName}" vào bản đồ!`);
  }
};

// Expose globally
window.AgriMap = AgriMap;

