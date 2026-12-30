/**
 * AGRIGIS DATA STORE & STATE MANAGER
 */

const AgriData = {
  data: null,
  geoJson: null,
  isLoaded: false,

  // Load datasets asynchronously or from embedded script
  async init() {
    try {
      // 1. Check embedded data first (works seamlessly with file:// protocol and offline)
      if (window.AGRI_RAW_DATA && window.AGRI_GEOJSON_DATA) {
        // Check if user has saved custom raw data in localStorage
        const savedRaw = localStorage.getItem('agrigis_custom_raw_data');
        if (savedRaw) {
          try {
            this.data = JSON.parse(savedRaw);
          } catch(e) {
            this.data = JSON.parse(JSON.stringify(window.AGRI_RAW_DATA));
          }
        } else {
          this.data = JSON.parse(JSON.stringify(window.AGRI_RAW_DATA));
        }
        
        // Check if user has saved custom edited GeoJSON in localStorage
        const savedGeo = localStorage.getItem('agrigis_custom_geojson');
        if (savedGeo) {
          try {
            this.geoJson = JSON.parse(savedGeo);
          } catch(e) {
            this.geoJson = JSON.parse(JSON.stringify(window.AGRI_GEOJSON_DATA));
          }
        } else {
          this.geoJson = JSON.parse(JSON.stringify(window.AGRI_GEOJSON_DATA));
        }
        
        this.ensureServiceItems();
        this.ensurePurchasingData();
        this.ensureSupplyData();
        this.ensureGisIds();
        this.recalculateKPIs();
        this.isLoaded = true;
        console.log('AgriData loaded from embedded storage:', {
          plots: this.data.plots.length,
          farmers: this.data.farmers.length,
          zones: this.data.zones.length,
          serviceItems: this.data.service_items.length,
          geoFeatures: this.geoJson.features.length
        });
        return true;
      }

      // 2. Fallback to fetch via HTTP/HTTPS
      const [resData, resGeo] = await Promise.all([
        fetch('data/data.json'),
        fetch('data/fields.geojson')
      ]);

      const rawJson = await resData.json();
      const geoJson = await resGeo.json();

      const savedRaw = localStorage.getItem('agrigis_custom_raw_data');
      this.data = savedRaw ? JSON.parse(savedRaw) : rawJson;

      const savedGeo = localStorage.getItem('agrigis_custom_geojson');
      this.geoJson = savedGeo ? JSON.parse(savedGeo) : geoJson;

      this.ensureServiceItems();
      this.ensurePurchasingData();
      this.ensureSupplyData();
      this.ensureGisIds();
      this.recalculateKPIs();
      this.isLoaded = true;
      console.log('AgriData loaded via fetch:', {
        plots: this.data.plots.length,
        farmers: this.data.farmers.length,
        zones: this.data.zones.length,
        serviceItems: this.data.service_items.length,
        purchasingSessions: this.data.purchasing_sessions.length,
        geoFeatures: this.geoJson.features.length
      });
      return true;
    } catch (err) {
      console.error('Failed to load AgriData:', err);
      return false;
    }
  },

  ensureServiceItems() {
    if (!this.data) this.data = {};
    if (!this.data.service_items || !Array.isArray(this.data.service_items) || this.data.service_items.length === 0) {
      this.data.service_items = [
        {
          id: "fee_irrigation",
          name: "Phí Thủy Lợi & Tưới Tiêu",
          unit: "m²",
          price_m2: 120,
          price_sao: 60000,
          is_active: true,
          description: "Phí điều tiết nước và nạo vét kênh mương nội đồng"
        },
        {
          id: "fee_plowing",
          name: "Dịch Vụ Làm Đất / Cày Ải",
          unit: "m²",
          price_m2: 250,
          price_sao: 125000,
          is_active: true,
          description: "Cày lật đất, bừa phẳng ruộng bằng máy cơ giới"
        },
        {
          id: "fee_harvest",
          name: "Dịch Vụ Máy Gặt Đập Liên Hợp",
          unit: "m²",
          price_m2: 300,
          price_sao: 150000,
          is_active: true,
          description: "Thu hoạch lúa và đóng bao cơ giới tại bờ ruộng"
        },
        {
          id: "fee_protection",
          name: "Quản Lý HTX & Bảo Vệ Thực Vật",
          unit: "m²",
          price_m2: 80,
          price_sao: 40000,
          is_active: true,
          description: "Công tác điều hành dịch vụ, dự tính dự báo rầy nâu sâu bệnh"
        }
      ];
    }
    if (!this.data.payments) this.data.payments = {};
  },

  ensurePurchasingData() {
    if (!this.data) this.data = {};
    if (!this.data.purchasing_sessions || !Array.isArray(this.data.purchasing_sessions)) {
      this.data.purchasing_sessions = [];
    }
    if (!this.data.remembered_prices) {
      this.data.remembered_prices = {
        "J02": 8500,
        "HG12": 8200,
        "HG244": 8300,
        "ĐT100": 8000,
        "HT1": 8100,
        "ST25": 9500
      };
    }
  },

  // =========================================================================
  // SUPPLY DISTRIBUTION CAMPAIGNS (PHÂN HỆ CẤP PHÁT VẬT TƯ NÔNG NGHIỆP)
  // =========================================================================
  getExactBaoTieuRows() {
    const raw = [
      ['01', 'Võ Dự', 'Phạm Xong', 'Lô 1', 480],
      ['02', 'Đặng Thị Bạn', 'Phạm Xong', 'Lô 1', 510],
      ['03', 'Phạm Trung', 'Phạm Trung', 'Lô 1', 815],
      ['04', 'Nguyễn Minh Tâm', 'Võ Thị Huệ', 'Lô 1', 900],
      ['05', 'Võ Khải', 'Võ Đá', 'Lô 1', 585],
      ['06', 'Võ Đá', 'Võ Đá', 'Lô 1', 465],
      ['07', 'Võ Kỳ', 'Đinh Thị Thương', 'Lô 1', 230],
      ['08', 'Nguyễn Thị Thu Thanh', 'Đinh Thị Thương', 'Lô 1', 680],
      ['09', 'Nguyễn Cứ (Tổ 5)', 'Nguyễn Cứ (Tổ 5)', 'Lô 1', 950],
      ['10', 'Đặng Thị Thi', 'Đặng Thị Thi', 'Lô 1', 960],
      ['11', 'Phan Lan', 'Lê Thị Bông', 'Lô 1', 960],
      ['12', 'Đặng Thử', 'Đặng Thử', 'Lô 1', 870],
      ['13', 'Võ Tuấn Hải', 'Võ Tuấn Hải', 'Lô 1', 970],
      ['14', 'Võ Tiến Dũng', 'Võ Hoàng Đại Việt', 'Lô 1', 920],
      ['15', 'Nguyễn Nghĩa', 'Nguyễn Đức Thanh', 'Lô 2', 1000],
      ['16', 'Nguyễn Hồng Sơn', 'Nguyễn Hồng Sơn', 'Lô 2', 320],
      ['17', 'Nguyễn Hoàng Lâm', 'Nguyễn Hồng Sơn', 'Lô 2', 500],
      ['18', 'Võ Long', 'Đặng Dốn', 'Lô 2', 950],
      ['19', 'Đặng Chinh', 'Đặng Chinh', 'Lô 2', 1650],
      ['20', 'Nguyễn Hồng', 'Nguyễn Hồng', 'Lô 2', 740],
      ['21', 'Đặng Năng', 'Đặng Dốn', 'Lô 2', 700],
      ['22', 'Đặng Văn Mười', 'Đặng Văn Mười', 'Lô 2', 1650],
      ['23', 'Đặng Lâng', 'Nguyễn Xin', 'Lô 2', 1250],
      ['24', 'Võ Tiến Dũng', 'Võ Tiến Dũng', 'Lô 2', 800],
      ['25', 'Nguyễn Thị Y', 'Phạm Xong', 'Lô 2', 400],
      ['26', 'Đặng Chiến', 'Đặng Chiến-B', 'Lô 2', 740],
      ['27', 'Đặng Hiệp', 'Đặng Hiệp', 'Lô 2', 1000],
      ['28', 'Phạm Ngữ', 'Phạm Xong', 'Lô 2', 790],
      ['29', 'Đặng Văn Quang', 'Đặng Văn Quang', 'Lô 3', 2150],
      ['30', 'Nguyễn Phận', 'Đặng Văn Quang', 'Lô 3', 500],
      ['31', 'Đặng Chiến', 'Đặng Chiến-B', 'Lô 3', 500],
      ['32', 'Đặng Dốn', 'Đặng Văn Quang', 'Lô 3', 1000],
      ['33', 'Đặng Quang Viên', 'Đặng Quang Viên', 'Lô 3', 600],
      ['34', 'Võ Thị Phước', 'Võ Đình Nguyên', 'Lô 3', 500],
      ['35', 'Nguyễn Nho', 'Nguyễn Nho', 'Lô 3', 500],
      ['36', 'Nguyễn Hồng', 'Nguyễn Hồng', 'Lô 3', 500],
      ['37', 'Đặng Hiệp', 'Trần Mai Trường', 'Lô 3', 500],
      ['38', 'Nguyễn Thị Thanh Vĩ', 'Trần Mai Trường', 'Lô 3', 500],
      ['39', 'Đinh Thị Thương', 'Đinh Thị Thương', 'Lô 3', 500],
      ['40', 'Nguyễn Lâm', 'Nguyễn Lâm', 'Lô 3', 500],
      ['41', 'Đặng Hồng - Học', 'Đặng Học', 'Lô 3', 500],
      ['42', 'Phạm Rô', 'Phạm Rô', 'Lô 3', 1000],
      ['43', 'Nguyễn Nhơn', 'Nguyễn Nhơn', 'Lô 3', 500],
      ['44', 'Đặng Văn Mười', 'Đinh Lệ', 'Lô 3', 500],
      ['45', 'Nguyễn Đính', 'Đặng Lào', 'Lô 3', 750],
      ['46', 'Lâm Tùng Nghĩa', 'Hồ Thị Vân', 'Lô 3', 750],
      ['47', 'Nguyễn Đính', 'Nguyễn Đính', 'Lô 5', 815],
      ['48', 'Lê Văn Hồng', 'Đặng Dốn', 'Lô 5', 1208],
      ['49', 'Đặng Toàn', 'Đặng Toàn', 'Lô 5', 476],
      ['50', 'Đặng Quang Viên', 'Đặng Quang Viên', 'Lô 5', 800],
      ['51', 'Đặng Thị Tâm', 'Đặng Quang - Hoài', 'Lô 5', 478],
      ['52', 'Đặng Quang - Hoài', 'Đặng Quang - Hoài', 'Lô 5', 480],
      ['53', 'Đặng Phước', 'Lê Thị Tằm', 'Lô 5', 384],
      ['54', 'Đặng Sơn', 'Trần Thị Toàn', 'Lô 5', 1150],
      ['55', 'Nguyễn Văn Lợi', 'Nguyễn Văn Lợi', 'Lô 5', 485],
      ['56', 'Trương Thị Tàu', 'Trương Thị Tàu', 'Lô 5', 485],
      ['57', 'Trần Thị Nga', 'Nguyễn Thị Được', 'Lô 5', 964],
      ['58', 'Đinh Ngọc Em', 'Đinh Thị Thương', 'Lô 5', 1156],
      ['59', 'Đặng Thị Nhỏ', 'Đặng Dốn', 'Lô 5', 1268],
      ['60', 'Bùi Thị Gái', 'Đặng Thử', 'Lô 5', 980],
      ['61', 'Võ Trung Thành', 'Võ Trung Thành', 'Lô 5', 728],
      ['62', 'Đặng Chiến', 'Đặng Chiến-B', 'Lô 6', 570],
      ['63', 'Phạm Mười', 'Phạm Thị Chín', 'Lô 6', 500],
      ['64', 'Đặng Văn Hùng - Oai', 'Đặng Văn Hùng - Oai', 'Lô 6', 500],
      ['65', 'Phạm Thị Hiệp', 'Nguyễn Côi', 'Lô 6', 700],
      ['66', 'Nguyễn Thị Năm', 'Võ Đình Nguyên', 'Lô 6', 500],
      ['67', 'Võ Diên', 'Võ Văn Vũ', 'Lô 6', 500],
      ['68', 'Nguyễn Cứ (Tổ 5)', 'Nguyễn Cứ (Tổ 5)', 'Lô 6', 370],
      ['69', 'Võ Lai', 'Võ Lai', 'Lô 6', 500],
      ['70', 'Đặng Văn Đối', 'Hồ Thị Vân', 'Lô 6', 500],
      ['71', 'Võ Sang', 'Võ Đình Nguyên', 'Lô 6', 500],
      ['72', 'Nguyễn Khanh', 'Nguyễn Tám', 'Lô 6', 500],
      ['73', 'Nguyễn Thị Sở', 'Nguyễn Côi', 'Lô 6', 500],
      ['74', 'Nguyễn Thị Phúc', 'Nguyễn Thị Phúc', 'Lô 6', 740],
      ['75', 'Nguyễn Hồng', 'Nguyễn Hồng', 'Lô 6', 487],
      ['76', 'Trần Đình Tân', 'Võ Thị Thu', 'Lô 6', 750],
      ['77', 'Nguyễn Xin', 'Nguyễn Xuân', 'Lô 6', 590],
      ['78', 'Đặng Thử', 'Đặng Thử', 'Lô 6', 790],
      ['79', 'Đặng Xuân Nhân', 'Đặng Thị Xuân', 'Lô 6', 1000],
      ['80', 'Đặng Chinh', 'Đặng Chinh', 'Lô 6', 590],
      ['81', 'Phạm Thị Tứ', 'Đặng Hoàng Bình', 'Lô 6', 440],
      ['82', 'Võ Thị Chi', 'Võ Thị Chi', 'Lô 6', 790],
      ['83', 'Nguyễn Thị Chuốt', 'Đặng Học', 'Lô 7', 500],
      ['84', 'Nguyễn Nhơn', 'Nguyễn Nhơn', 'Lô 7', 500],
      ['85', 'Nguyễn Nho', 'Nguyễn Nho', 'Lô 7', 500],
      ['86', 'Lâm Tùng Nghĩa', 'Hồ Thị Vân', 'Lô 7', 500],
      ['87', 'Võ Sáu', 'Võ Sáu', 'Lô 7', 500],
      ['88', 'Bùi Hiếu Mạnh', 'Bùi Hiếu Mạnh', 'Lô 7', 500],
      ['89', 'Nguyễn Đính', 'Đặng Dốn', 'Lô 7', 1500],
      ['90', 'Phan Lan', 'Lê Thị Bông', 'Lô 7', 1830],
      ['91', 'Đặng Văn Quang', 'Đặng Dốn', 'Lô 7', 1500],
      ['92', 'Võ Thị Thủy', 'Võ Thị Thủy', 'Lô 7', 500],
      ['93', 'Đặng Chinh', 'Đặng Chinh', 'Lô 7', 1000],
      ['94', 'Lâm Tùng Nghĩa', 'Đặng Lào', 'Lô 7', 500],
      ['95', 'Phạm Xong', 'Đặng Lào', 'Lô 7', 500],
      ['96', 'Đặng Văn Mười', 'Đặng Lào', 'Lô 7', 500],
      ['97', 'Nguyễn Thị Thanh Vĩ', 'Bùi Hiếu Mạnh', 'Lô 7', 500],
      ['98', 'Đinh Thị Thương', 'Đinh Thị Thương', 'Lô 7', 700],
      ['99', 'Lê Thị Tơ', 'Lê Thị Tơ', 'Lô 10', 1062],
      ['100', 'Đinh Lệ', 'Đinh Lệ', 'Lô 10', 483],
      ['101', 'Nguyễn Đính', 'Nguyễn Nho', 'Lô 10', 480],
      ['102', 'Nguyễn Nho', 'Nguyễn Nho', 'Lô 10', 477],
      ['103', 'Nguyễn Nhơn', 'Nguyễn Nhơn', 'Lô 10', 477],
      ['104', 'Đặng Xuân Nhân', 'Đặng Xuân Lư', 'Lô 10', 960],
      ['105', 'Đặng Năng', 'Đặng Mau', 'Lô 10', 974],
      ['106', 'Nguyễn Quang Thơ', 'Nguyễn Quang Thơ', 'Lô 10', 1665],
      ['107', 'Phạm Công Anh', 'Phạm Công Anh', 'Lô 10', 960],
      ['108', 'Nguyễn Thị Chiến', 'Đặng Thị Bảy', 'Lô 10', 945],
      ['109', 'Nguyễn Thị Xuân Hương', 'Bùi Hiếu Tàu', 'Lô 10', 970],
      ['110', 'Bùi Đức', 'Bùi Hiếu Tàu', 'Lô 10', 480],
      ['111', 'Nguyễn Hồng Sơn', 'Đặng Mau', 'Lô 10', 480],
      ['112', 'Võ Thị Phước', 'Võ Thị Phước', 'Lô 10', 482],
      ['113', 'Đặng Thị Bé', 'Đặng Thị Bé', 'Lô 10', 964],
      ['114', 'Nguyễn Ngọc Ngân', 'Nguyễn Côi', 'Lô 10', 355],
      ['115', 'Đinh Tuân', 'Đinh Tuân', 'Lô 11', 1100],
      ['116', 'Võ Lai', 'Võ Lai', 'Lô 11', 1000],
      ['117', 'Nguyễn Ngọc Ngân', 'Đặng Thị Tương', 'Lô 11', 1150],
      ['118', 'Đặng Bồi', 'Đặng Bồi', 'Lô 11', 1000],
      ['119', 'Nguyễn Thị Xuân Hương', 'Bùi Hiếu Mạnh', 'Lô 11', 950],
      ['120', 'Võ Sáu', 'Võ Sáu', 'Lô 11', 1000],
      ['121', 'Nguyễn Thị Bình', 'Nguyễn Thị Bình', 'Lô 11', 1000],
      ['122', 'Lê Văn Hồng', 'Đặng Dốn', 'Lô 11', 1445],
      ['123', 'Nguyễn Sự', 'Nguyễn Sự', 'Lô 11', 800],
      ['124', 'Võ Đá', 'Võ Đá', 'Lô 11', 500],
      ['125', 'Trương Thị Thu Trang', 'Võ Tiến Dũng', 'Lô 11', 750],
      ['126', 'Đặng Lộc', 'Đặng Lộc', 'Lô 11', 1000],
      ['127', 'Đặng Thị Đoan', 'Võ Thị Phước', 'Lô 11', 1035],
      ['128', 'Nguyễn Kiện', 'Đặng Thị Ngọc Bích', 'Lô 12', 960],
      ['129', 'Võ Thiệu', 'Võ Hoàng', 'Lô 12', 990],
      ['130', 'Đặng Đa', 'Đặng Lạc', 'Lô 12', 990],
      ['131', 'Trần Đình Tân', 'Võ Thị Phước', 'Lô 12', 1000],
      ['132', 'Phạm Thước', 'Phạm Văn Tiến', 'Lô 12', 1640],
      ['133', 'Hồ Liền', 'Hồ Thị Vân', 'Lô 12', 490],
      ['134', 'Phạm Kim Sơn', 'Hồ Thị Vân', 'Lô 12', 1000],
      ['135', 'Đinh Thị Thương', 'Đinh Thị Thương', 'Lô 12', 1140],
      ['136', 'Lê Thị Mẹo', 'Nguyễn Tàu', 'Lô 12', 820],
      ['137', 'Phạm Ngữ', 'Phạm Mười', 'Lô 12', 890],
      ['138', 'Trần Thị Ân', 'Nguyễn Văn Lợi', 'Lô 12', 1100],
      ['139', 'Võ Nha', 'Phạm Xong', 'Lô 12', 1580],
      ['140', 'Nguyễn Thị Xí', 'Phạm Xong', 'Lô 15', 705],
      ['141', 'Phạm Xong', 'Phạm Xong', 'Lô 15', 475],
      ['142', 'Võ Thanh Long', 'Võ Thanh Long', 'Lô 15', 860],
      ['143', 'Nguyễn Cứ (Tổ 5)', 'Nguyễn Cứ (Tổ 5)', 'Lô 15', 960],
      ['144', 'Phạm Trung', 'Phạm Trung', 'Lô 15', 715],
      ['145', 'Nguyễn Văn Lợi', 'Nguyễn Văn Lợi', 'Lô 15', 480],
      ['146', 'Nguyễn Văn Ích', 'Nguyễn Văn Ích', 'Lô 15', 490],
      ['147', 'Đặng Thị Quí', 'Đặng Hiệp', 'Lô 15', 473],
      ['148', 'Đặng Toản', 'Đặng Toản', 'Lô 15', 852],
      ['149', 'Nguyễn Nghĩa', 'Nguyễn Thị Bốn', 'Lô 16', 1067],
      ['150', 'Võ Long', 'Nguyễn Xin', 'Lô 16', 600],
      ['151', 'Nguyễn Sự', 'Nguyễn Sự', 'Lô 16', 1000],
      ['152', 'Phan Lan', 'Lê Thị Bông', 'Lô 16', 750],
      ['153', 'Lê Thị Mẹo', 'Nguyễn Tàu', 'Lô 16', 700],
      ['154', 'Đinh Tuân', 'Đinh Tuân', 'Lô 16', 700],
      ['155', 'Nguyễn Quang Thơ', 'Đinh Tuân', 'Lô 16', 600],
      ['156', 'Đặng Hiền', 'Đặng Văn Quân', 'Lô 16', 700],
      ['157', 'Võ Nhân', 'Đặng Hiệp', 'Lô 16', 500],
      ['158', 'Võ Văn Vũ', 'Võ Văn Vũ', 'Lô 16', 660],
      ['159', 'Võ Diên', 'Võ Văn Vũ', 'Lô 16', 600],
      ['160', 'Nguyễn Cứ (Tổ 5)', 'Nguyễn Cứ (Tổ 5)', 'Lô 16', 360],
      ['161', 'Đặng Thị Khoái', 'Phạm Phú Quốc', 'Lô 16', 550],
      ['162', 'Lâm Tùng Nghĩa', 'Hồ Thị Vân', 'Lô 16', 372],
      ['163', 'Đặng Thị Bình', 'Đặng Thị Bình', 'Lô 16', 500],
      ['164', 'Võ Thị Mẫn', 'Đặng Thị Tương', 'Lô 16', 500],
      ['165', 'Đặng Văn Đối', 'Phạm Trung', 'Lô 16', 583],
      ['166', 'Nguyễn Thị Năm', 'Nguyễn Thị Năm', 'Lô 16', 500],
      ['167', 'Phạm Thị Chín', 'Phạm Thị Chín', 'Lô 16', 660],
      ['168', 'Đặng Thị Bé', 'Đặng Thị Bé', 'Lô 17', 500],
      ['169', 'Đặng Thị Hồng', 'Đặng Thị Thi', 'Lô 17', 800],
      ['170', 'Nguyễn Thị Tùng', 'Đặng Thống', 'Lô 17', 934],
      ['171', 'Nguyễn Thị Y', 'Nguyễn Thị Y', 'Lô 17', 500],
      ['172', 'Đặng Tàu', 'Đặng Tàu', 'Lô 17', 815],
      ['173', 'Nguyễn Thị Chiến', 'Nguyễn Thị Chiến', 'Lô 17', 750],
      ['174', 'Vũ Thị Dung', 'Trần Mai Trường', 'Lô 17', 1000],
      ['175', 'Nguyễn Phận', 'Nguyễn Phận', 'Lô 17', 900],
      ['176', 'Phạm Lưỡng', 'Phạm Thị Pha', 'Lô 17', 800],
      ['177', 'Võ Thiệu', 'Võ Hoàng', 'Lô 17', 500],
      ['178', 'Võ Thị Phước', 'Võ Thị Phước', 'Lô 17', 500],
      ['179', 'Võ Hiệu', 'Võ Hiệu', 'Lô 17', 800],
      ['180', 'Phạm Văn Quang', 'Phạm Văn Quang', 'Lô 17', 800],
      ['181', 'Võ Hoàng', 'Võ Hoàng', 'Lô 17', 500],
      ['182', 'Đặng Bồi', 'Đặng Thị Tạo', 'Lô 17', 510],
      ['183', 'Đặng Quang Viên', 'Đặng Thị Tạo', 'Lô 17', 510],
      ['184', 'Lê Thị Mẹo', 'Nguyễn Tàu', 'Lô 17', 1100],
      ['185', 'Võ Thị Thu Vân', 'Trương Thị Tàu', 'Lô 17', 750],
      ['186', 'Thái Thị Tuyết', 'Thái Thị Tuyết', 'Lô 17', 746]
    ];
    return raw.map(([stt, chu_ruong, ho_sx, xu_dong, tong_dt]) => ({
      id: 'bt_' + stt,
      stt: stt,
      chu_ruong: chu_ruong,
      ho_sx: ho_sx,
      xu_dong: xu_dong,
      tong_dt: tong_dt
    }));
  },

  getExactHG383Rows() {
    const raw = [
      ['01', 'Đặng Hiệp', 'Đặng Hiệp', 'Lô 11 Thổ', 510],
      ['02', 'Nguyễn Thị Chuốt', 'Đặng Hiệp', 'Lô 11 Thổ', 500],
      ['03', 'Nguyễn Minh Tâm', 'Võ Thị Huệ', 'Lô 11 Thổ', 810],
      ['04', 'Võ Dự', 'Võ Thị Thủy', 'Lô 11 Thổ', 1000],
      ['05', 'Đặng Thị Hoa', 'Đặng Thị Hoa', 'Lô 11 Thổ', 645],
      ['06', 'Nguyễn Kiện', 'Đặng Thị Ngọc Bích', 'Lô 11 Thổ', 440],
      ['07', 'Đặng Lào', 'Đặng Lào', 'Lô 11 Thổ', 465],
      ['08', 'Đặng Quang - Hoài', 'Đặng Quang - Hoài', 'Lô 11 Thổ', 905],
      ['09', 'Võ Nha', 'Võ Đình Nguyên', 'Lô 11 Thổ', 1000],
      ['10', 'Nguyễn Quang Thơ', 'Đặng Quang - Hoài', 'Lô 11 Thổ', 720],
      ['11', 'Phạm Giàu', 'Phạm Rô', 'Lô 12 Thổ', 570],
      ['12', 'Đặng Phước', 'Lê Thị Tằm', 'Lô 12 Thổ', 495],
      ['13', 'Lê Trình', 'Đặng Thứ', 'Lô 12 Thổ', 1000],
      ['14', 'Bùi Thị Gái', 'Đặng Thứ', 'Lô 12 Thổ', 715],
      ['15', 'Đặng Đoàn', 'Đặng Quang Viên', 'Lô 12 Thổ', 1000],
      ['16', 'Đặng La', 'Đặng Sanh', 'Lô 12 Thổ', 1240],
      ['17', 'Đặng Quang Viên', 'Đặng Quang Viên', 'Lô 12 Thổ', 510],
      ['18', 'Trương Thị Phượng', 'Võ Thị Thu', 'Lô 12 Thổ', 460],
      ['19', 'Võ Miên', 'Võ Thành Trưởng', 'Lô 12 Thổ', 1030],
      ['20', 'Võ Tuấn Hải', 'Võ Thành Trưởng', 'Lô 12 Thổ', 590],
      ['21', 'Đặng Thị Kiệu', 'Đặng Chinh', 'Lô 14 Thổ', 463],
      ['22', 'Đặng Chinh', 'Đặng Chinh', 'Lô 14 Thổ', 515],
      ['23', 'Phạm Thước', 'Phạm Văn Tiến', 'Lô 14 Thổ', 566],
      ['24', 'Đặng Thị Tâm', 'Đặng Điền', 'Lô 14 Thổ', 412],
      ['25', 'Đặng Thị Thi', 'Đặng Thị Thi', 'Lô 14 Thổ', 566],
      ['26', 'Võ Nha', 'Nguyễn Sự', 'Lô 14 Thổ', 412],
      ['27', 'Đinh Nghiêm', 'Đinh Lệ', 'Lô 14 Thổ', 517],
      ['28', 'Đặng Thị Hoa', 'Đặng Thị Hoa', 'Lô 14 Thổ', 309],
      ['29', 'Trần Thị Nga', 'Đặng Văn Dũng', 'Lô 14 Thổ', 412],
      ['30', 'Đặng Dốn', 'Đặng Dốn', 'Lô 14 Thổ', 511],
      ['31', 'Phạm Công Anh', 'Đặng Tân', 'Lô 14 Thổ', 309],
      ['32', 'Nguyễn Quang Thơ', 'Đặng Toàn', 'Lô 14 Thổ', 412],
      ['33', 'Nguyễn Keo', 'Nguyễn Đức Thanh', 'Lô 14 Thổ', 758],
      ['34', 'Võ Thị Bút', 'Đặng Lào', 'Lô 14 Thổ', 515],
      ['35', 'Thái Thị Tuyết', 'Đặng Thiệu', 'Lô 14 Thổ', 515],
      ['36', 'Đặng Hiền', 'Đặng Điền', 'Lô 14 Thổ', 568],
      ['37', 'Đặng Điền', 'Đặng Điền', 'Lô 14 Thổ', 565],
      ['38', 'Võ Thanh Long', 'Võ Thanh Long', 'Lô 14 Thổ', 509],
      ['39', 'Võ Hiệu', 'Võ Hoàng', 'Lô 14 Thổ', 505],
      ['40', 'Trương Thị Phượng', 'Võ Tiến Dũng', 'Lô 15 Thổ', 400],
      ['41', 'Dương Thị Tâm', 'Dương Thị Tâm', 'Lô 15 Thổ', 512],
      ['42', 'Đặng Thị Tựu', 'Đặng Thị Tựu', 'Lô 15 Thổ', 500],
      ['43', 'Phạm Công Anh', 'Đặng Tân', 'Lô 15 Thổ', 765],
      ['44', 'Võ Khải', 'Võ Thị Lịch', 'Lô 15 Thổ', 1000],
      ['45', 'Võ Sáu', 'Võ Sáu', 'Lô 15 Thổ', 852],
      ['46', 'Lê Duy Mỹ', 'Đặng Văn Bảy', 'Lô 16 Thổ', 1200],
      ['47', 'Đặng Điền', 'Đặng Điền', 'Lô 16 Thổ', 1020],
      ['48', 'Võ Thị Bút', 'Phạm Trung', 'Lô 16 Thổ', 600],
      ['49', 'Đặng Thọ', 'Đặng Thọ', 'Lô 16 Thổ', 400],
      ['50', 'Đặng Văn Bảy', 'Đặng Văn Bảy', 'Lô 16 Thổ', 850],
      ['51', 'Đặng Văn Bảy', 'Đặng Văn Bảy', 'Lô 17 Thổ', 960],
      ['52', 'Đặng Thị Tâm', 'Đặng Văn Bảy', 'Lô 17 Thổ', 885],
      ['53', 'Đặng Soạn', 'Đặng Văn Quân', 'Lô 18 Thổ', 980],
      ['54', 'Đặng Thứ', 'Đặng Văn Quân', 'Lô 18 Thổ', 480],
      ['55', 'Nguyễn Thị Hào', 'Đặng Thị Tâm', 'Lô 18 Thổ', 610],
      ['56', 'Võ Diên', 'Đặng Tân', 'Lô 18 Thổ', 885],
      ['57', 'Võ Văn Vũ', 'Đặng Tân', 'Lô 18 Thổ', 685],
      ['58', 'Phan Thị Thời', 'Đặng Văn Bảy', 'Lô 18 Thổ', 580],
      ['59', 'Đặng Thứ', 'Đặng Thứ', 'Lô 18 Thổ', 650],
      ['60', 'Đặng Thị Bạn', 'Phạm Nhân', 'Lô 19 Thổ', 1000],
      ['61', 'Đặng Đa', 'Đặng Lạc', 'Lô 19 Thổ', 1200],
      ['62', 'Đặng Lộc', 'Đặng Lộc', 'Lô 19 Thổ', 500],
      ['63', 'Phạm Kim Sơn', 'Đặng Hiệp', 'Lô 19 Thổ', 900],
      ['64', 'Phạm Văn Quang', 'Phạm Văn Quang', 'Lô 19 Thổ', 1000],
      ['65', 'Võ Kỳ', 'Võ Kỳ', 'Lô 19 Thổ', 500],
      ['66', 'Võ Di', 'Võ Tiến Dũng', 'Lô 19 Thổ', 600],
      ['67', 'Nguyễn Thị Bình', 'Nguyễn Thị Bình', 'Lô 20 Thổ', 885],
      ['68', 'Phạm Ngữ', 'Võ Trung Thành', 'Lô 20 Thổ', 805],
      ['69', 'Nguyễn Ngọc Ngân', 'Đặng Thị Tương', 'Lô 20 Thổ', 915],
      ['70', 'Nguyễn Kiện', 'Nguyễn Kiện', 'Lô 20 Thổ', 600],
      ['71', 'Đặng Văn Bảy', 'Đặng Văn Bảy', 'Lô 20 Thổ', 1255],
      ['72', 'Đặng Thị Nhí', 'Đặng Thị Nhí', 'Lô 21 Thổ', 500],
      ['73', 'Võ Trung Thành', 'Võ Trung Thành', 'Lô 21 Thổ', 508],
      ['74', 'Nguyễn Ngọc Ngân', 'Đặng Thị Tương', 'Lô 21 Thổ', 277],
      ['75', 'Đặng Thị Nhí', 'Hồ Thị Vân', 'Lô 21 Thổ', 705],
      ['76', 'Võ Nhân', 'Hồ Thị Vân', 'Lô 21 Thổ', 560],
      ['77', 'Đặng Thị Sim', 'Đặng Thị Sim', 'Lô 22 Thổ', 750],
      ['78', 'Hồ Thị Liên', 'Hồ Thị Vân', 'Lô 22 Thổ', 750],
      ['79', 'Phạm Thị Pha', 'Phạm Thị Pha', 'Lô 22 Thổ', 1000],
      ['80', 'Đặng Thị Thi', 'Đặng Văn Quân', 'Lô 22 Thổ', 750],
      ['81', 'Phạm Thị Lang', 'Phạm Xong', 'Lô 22 Thổ', 505],
      ['82', 'Nguyễn Thị Hào', 'Phạm Xong', 'Lô 22 Thổ', 510],
      ['83', 'Phạm Thị Liên', 'Phạm Xong', 'Lô 22 Thổ', 500],
      ['84', 'Võ Nhân', 'Đặng Toàn', 'Lô 22 Thổ', 705],
      ['85', 'Võ Long', 'Đặng Toàn', 'Lô 22 Thổ', 721],
      ['86', 'Đặng Hiền', 'Võ Thị Thu', 'Lô 23 Thổ', 520],
      ['87', 'Đặng Thị Kiệu', 'Võ Thị Thu', 'Lô 23 Thổ', 500],
      ['88', 'Võ Dự', 'Đặng Văn Quân', 'Lô 23 Thổ', 500],
      ['89', 'Đặng Văn Đối', 'Hồ Thị Vân', 'Lô 23 Thổ', 1200],
      ['90', 'Đặng Chinh', 'Đặng Toàn', 'Lô 23 Thổ', 465],
      ['91', 'Đặng Toàn', 'Đặng Toàn', 'Lô 23 Thổ', 510],
      ['92', 'Nguyễn Thị Phúc', 'Đặng Toàn', 'Lô 23 Thổ', 510],
      ['93', 'Đặng Tàu', 'Đặng Toàn', 'Lô 23 Thổ', 500],
      ['94', 'Võ Diên', 'Đặng Văn Dũng', 'Lô 23 Thổ', 688],
      ['95', 'Phạm Thị Pha', 'Phạm Thị Pha', 'Lô 9-Lúa', 300],
      ['96', 'Nguyễn Thị Chuốt', 'Đặng Hiệp', 'Lô 9-Lúa', 340],
      ['97', 'Võ Diên', 'Đặng Hiệp', 'Lô 9-Lúa', 400],
      ['98', 'Đặng Đa', 'Võ Thị Lịch', 'Lô 9-Lúa', 420],
      ['99', 'Lê Duy Mỹ', 'Lê Duy Mỹ', 'Lô 9-Lúa', 470],
      ['100', 'Nguyễn Thị Bình', 'Nguyễn Thị Bình', 'Lô 9-Lúa', 300],
      ['101', 'Đặng Toản', 'Nguyễn Thị Bình', 'Lô 9-Lúa', 350],
      ['102', 'Nguyễn Nghĩa', 'Nguyễn Đức Thanh', 'Lô 9-Lúa', 650],
      ['103', 'Võ Thị Chi', 'Võ Thị Chi', 'Lô 9-Lúa', 300],
      ['104', 'Đặng Văn Đối', 'Đặng Văn Đối', 'Lô 9-Lúa', 650],
      ['105', 'Nguyễn Ngọc Quý', 'Nguyễn Ngọc Quý', 'La Châu', 662],
      ['106', 'Đặng Văn Em', 'Đặng Văn Em', 'La Châu', 500],
      ['107', 'Phùng Thị Nga', 'Đặng Công Khanh', 'La Châu', 435],
      ['108', 'Đặng Điện', 'Đặng Minh Thành', 'La Châu', 583],
      ['109', 'Nguyễn Thị Thu Nga', 'Nguyễn Thị Thu Nga', 'La Châu', 315],
      ['110', 'Nguyễn Thị Thịnh', 'Đặng Ngọc Long', 'La Châu', 750],
      ['111', 'Nguyễn Thị Chuốt', 'Ngô Thanh Hùng', 'La Châu', 400],
      ['112', 'Nguyễn Thị Xí', 'Ngô Thanh Hùng', 'La Châu', 140],
      ['113', 'Phạm Thị Như', 'Phạm Thị Như', 'La Châu', 260],
      ['114', 'Võ Đình Phú', 'Đặng Văn Thống', 'La Châu', 570],
      ['115', 'Nguyễn Phượng', 'Đặng Văn Thống', 'La Châu', 535],
      ['116', 'Nguyễn Phương', 'Nguyễn Phương', 'La Châu', 710],
      ['117', 'Trần Thị Huệ', 'Trần Thị Huệ', 'La Châu', 784],
      ['118', 'Đặng Thành', 'Đặng Thành', 'La Châu', 750],
      ['119', 'Đinh Thị Em', 'Đinh Thị Em', 'La Châu', 705],
      ['120', 'Đặng Thị Nhường', 'Lê Thị Thanh', 'La Châu', 370],
      ['121', 'Lê Thị Thanh', 'Lê Thị Thanh', 'La Châu', 530],
      ['122', 'Võ Trợ', 'Đặng Văn Dũng (Tổ 3)', 'La Châu', 480],
      ['123', 'Võ Sản', 'Võ Sản', 'La Châu', 460],
      ['124', 'Nguyễn Tàu', 'Nguyễn Tàu', 'La Châu', 770],
      ['125', 'Nguyễn Phương', 'Nguyễn Phương', 'La Châu', 600],
      ['126', 'Võ Văn Phi Hùng', 'Võ Văn Phi Hùng', 'La Châu', 800],
      ['127', 'Đặng Hiển', 'Đặng Văn Dũng (Tổ 3)', 'La Châu', 450],
      ['128', 'Lê Thị Thanh', 'Lê Thị Thanh', 'La Châu', 940],
      ['129', 'Nguyễn Thị Anh', 'Nguyễn Thị Anh', 'La Châu', 495],
      ['130', 'Nguyễn Yên', 'Đinh Thị Em', 'La Châu', 230],
      ['131', 'Đinh Thị Em', 'Đinh Thị Em', 'La Châu', 265],
      ['132', 'Phạm Thị Tý', 'Nguyễn Hơn', 'La Châu', 1232],
      ['133', 'Nguyễn Thị Vọng', 'Đặng Ký', 'La Châu', 840],
      ['134', 'Đặng Lư', 'Nguyễn Mỹ', 'La Châu', 500],
      ['135', 'Nguyễn Thuận', 'Nguyễn Thuận', 'La Châu', 1142],
      ['136', 'Đặng Thị Tuôi', 'Nguyễn Thị Kiêu', 'La Châu', 575],
      ['137', 'Mã Văn Cường', 'Đặng Tiếu', 'La Châu', 500],
      ['138', 'Nguyễn Thị Thịnh', 'Đặng Ngọc Long', 'La Châu', 500],
      ['139', 'Đặng Ngọc Liên', 'Đặng Ngọc Liên', 'La Châu', 570],
      ['140', 'Võ Đình Phú', 'Nguyễn Pháp', 'La Châu', 800],
      ['141', 'Nguyễn Sàng', 'Nguyễn Anh Phúc', 'La Châu', 570],
      ['142', 'Nguyễn Thị Mai', 'Nguyễn Thị Mai', 'La Châu', 940],
      ['143', 'Đặng Thanh', 'Đặng Tấn', 'La Châu', 240],
      ['144', 'Nguyễn Châu', 'Nguyễn Châu', 'La Châu', 560],
      ['145', 'Nguyễn Nhựt', 'Nguyễn Nhựt', 'La Châu', 1200],
      ['146', 'Đặng Điện', 'Đặng Ngọc Tiến', 'La Châu', 742],
      ['147', 'Đặng Thanh', 'Đặng Tấn', 'La Châu', 438],
      ['148', 'Đặng Tơ', 'Nguyễn Hùng Sơn', 'La Châu', 500],
      ['149', 'Nguyễn Mỹ', 'Nguyễn Mỹ', 'La Châu', 510],
      ['150', 'Lê Thị Thanh', 'Lê Thị Thanh', 'La Châu', 1026],
      ['151', 'Võ Đình Phú', 'Võ Đình Phú', 'La Châu', 618],
      ['152', 'Nguyễn Thị Miên', 'Đinh Thị Vân', 'La Châu', 382],
      ['153', 'Đinh Thị Hường', 'Đinh Thị Hường', 'La Châu', 785],
      ['154', 'Nguyễn Sàng', 'Nguyễn Sàng', 'La Châu', 105],
      ['155', 'Nguyễn Phương', 'Nguyễn Phương', 'La Châu', 1568],
      ['156', 'Đặng Thị Bích Sơn', 'Đặng Văn Dũng (Tổ 3)', 'La Châu', 784],
      ['157', 'Lê Thị Thanh', 'Nguyễn Mộng Hùng', 'La Châu', 515],
      ['158', 'Nguyễn Ngọc Bài', 'Nguyễn Ngọc Sơn', 'La Châu', 350],
      ['159', 'Nguyễn Phượng', 'Nguyễn Phượng', 'La Châu', 1035],
      ['160', 'Nguyễn Hường', 'Nguyễn Hường', 'La Châu', 1000],
      ['161', 'Nguyễn Thị Ngự', 'Nguyễn Thị Hường', 'La Châu', 600],
      ['162', 'Nguyễn Sảy', 'Nguyễn Hùng Sơn', 'La Châu', 650],
      ['163', 'Nguyễn Hùng Sơn', 'Nguyễn Hùng Sơn', 'La Châu', 650],
      ['164', 'Nguyễn Ngọc Bài', 'Nguyễn Ngọc Sơn', 'La Châu', 1100],
      ['165', 'Phạm Phú Tế', 'Nguyễn Phương', 'La Châu', 810],
      ['166', 'Nguyễn Thị Trung', 'Đặng Ngọc Liên', 'La Châu', 725],
      ['167', 'Nguyễn Thị Huệ', 'Nguyễn Văn Vinh', 'La Châu', 640],
      ['168', 'Nguyễn Thị Huệ', 'Nguyễn Văn Vinh', 'La Châu', 85],
      ['169', 'Ngô Thị Thu Thảo', 'Ngô Thị Thu Thảo', 'La Châu', 750],
      ['170', 'Nguyễn Thị Đinh', 'Nguyễn Thị Hiếu', 'La Châu', 500],
      ['171', 'Nguyễn Thị Lan', 'Nguyễn Châu', 'La Châu', 500]
    ];
    return raw.map(([stt, chu_ruong, ho_sx, xu_dong, tong_dt]) => ({
      id: 'hg_' + stt,
      stt: stt,
      chu_ruong: chu_ruong,
      ho_sx: ho_sx,
      xu_dong: xu_dong,
      tong_dt: tong_dt
    }));
  },

  ensureSupplyData() {
    if (!this.data) this.data = {};
    const defaultBaoTieu = {
      id: 'camp_baotieu_antrach',
      name: 'Mô hình liên kết sản xuất bao tiêu sản phẩm',
      season: 'Đông Xuân 2026-2027',
      location: 'An Trạch',
      zones: [
        'Lô 1', 'Lô 2', 'Lô 3', 'Lô 5', 'Lô 6', 'Lô 7',
        'Lô 10', 'Lô 11', 'Lô 12', 'Lô 15', 'Lô 16', 'Lô 17'
      ],
      rows: this.getExactBaoTieuRows(),
      signer_left: 'ĐẠI DIỆN BND THÔN AN TRẠCH',
      signer_right: 'ĐẠI DIỆN HTX HÒA TIẾN 2',
      items: [
        { id: 'sup_bt_seed', name: 'Giống cấp', rate_per_sao: 3, unit: 'kg', unit_price: 28000, decimals: 1, actual_issued: 860, is_active: true },
        { id: 'sup_bt_visinh', name: 'Phân Vi sinh', rate_per_sao: 70, unit: 'kg', unit_price: 4000, decimals: 0, actual_issued: 21454, is_active: true },
        { id: 'sup_bt_dam', name: 'Đạm', rate_per_sao: 3, unit: 'kg', unit_price: 19000, decimals: 1, actual_issued: 966, is_active: true },
        { id: 'sup_bt_lan', name: 'Lân', rate_per_sao: 2.5, unit: 'kg', unit_price: 11000, decimals: 1, actual_issued: 750, is_active: true },
        { id: 'sup_bt_kali', name: 'Kali', rate_per_sao: 2.5, unit: 'kg', unit_price: 18000, decimals: 1, actual_issued: 750, is_active: true }
      ],
      distributions: {},
      created_at: new Date().toISOString()
    };

    const defaultHG383 = {
      id: 'camp_hg383_dx2627',
      name: 'Mô hình khảo nghiệm giống HG383',
      season: 'Đông Xuân 2026-2027',
      location: 'An Trạch',
      zones: [
        'Lô 11 Thổ', 'Lô 12 Thổ', 'Lô 14 Thổ', 'Lô 15 Thổ',
        'Lô 16 Thổ', 'Lô 17 Thổ', 'Lô 18 Thổ', 'Lô 19 Thổ',
        'Lô 20 Thổ', 'Lô 21 Thổ', 'Lô 22 Thổ', 'Lô 23 Thổ',
        'Lô 9-Lúa', 'La Châu'
      ],
      rows: this.getExactHG383Rows(),
      signer_left: 'ĐẠI DIỆN BND THÔN AN TRẠCH',
      signer_right: 'ĐẠI DIỆN HTX HÒA TIẾN 2',
      items: [
        { id: 'sup_hg383_seed', name: 'Giống HG383', rate_per_sao: 6, unit: 'kg', unit_price: 28000, decimals: 0, actual_issued: null, is_active: true },
        { id: 'sup_hg383_hc15_1', name: 'HC15-1', rate_per_sao: 50, unit: 'kg', unit_price: 4000, decimals: 0, actual_issued: null, is_active: true },
        { id: 'sup_hg383_hc15_2', name: 'HC15-2', rate_per_sao: 20, unit: 'kg', unit_price: 4000, decimals: 0, actual_issued: null, is_active: true },
        { id: 'sup_hg383_ure', name: 'URE', rate_per_sao: 2.5, unit: 'kg', unit_price: 19000, decimals: 0, actual_issued: 580, is_active: true },
        { id: 'sup_hg383_lan', name: 'Lân', rate_per_sao: 2, unit: 'kg', unit_price: 11000, decimals: 0, actual_issued: 510, is_active: true },
        { id: 'sup_hg383_kali', name: 'Kali', rate_per_sao: 1.5, unit: 'kg', unit_price: 18000, decimals: 0, actual_issued: 340, is_active: true }
      ],
      distributions: {},
      created_at: new Date().toISOString()
    };

    if (!this.data.supply_campaigns || !Array.isArray(this.data.supply_campaigns) || this.data.supply_campaigns.length === 0) {
      this.data.supply_campaigns = [defaultBaoTieu, defaultHG383];
      this.data.supply_data_version = 3;
      return;
    }

    // Automatic upgrade to exact datasets while keeping user campaigns & distributions
    let changed = false;
    if ((this.data.supply_data_version || 0) < 2) {
      const btIdx = this.data.supply_campaigns.findIndex(c => c.id === 'camp_baotieu_antrach');
      if (btIdx >= 0) {
        const existing = this.data.supply_campaigns[btIdx];
        const upgraded = {
          ...defaultBaoTieu,
          distributions: existing.distributions || {},
          created_at: existing.created_at || defaultBaoTieu.created_at
        };
        this.data.supply_campaigns.splice(btIdx, 1);
        this.data.supply_campaigns.unshift(upgraded);
      } else {
        this.data.supply_campaigns.unshift(defaultBaoTieu);
      }
      this.data.supply_data_version = 2;
      changed = true;
    }

    if ((this.data.supply_data_version || 0) < 3) {
      const hgIdx = this.data.supply_campaigns.findIndex(c => c.id === 'camp_hg383_dx2627');
      if (hgIdx >= 0) {
        const existing = this.data.supply_campaigns[hgIdx];
        this.data.supply_campaigns[hgIdx] = {
          ...defaultHG383,
          distributions: existing.distributions || {},
          created_at: existing.created_at || defaultHG383.created_at
        };
      } else {
        this.data.supply_campaigns.push(defaultHG383);
      }
      this.data.supply_data_version = 3;
      changed = true;
    }

    // Ensure both standard models always exist if missing from stale sync/localStorage
    if (!this.data.supply_campaigns.some(c => c.id === 'camp_baotieu_antrach')) {
      this.data.supply_campaigns.unshift(defaultBaoTieu);
      changed = true;
    }
    if (!this.data.supply_campaigns.some(c => c.id === 'camp_hg383_dx2627')) {
      this.data.supply_campaigns.push(defaultHG383);
      changed = true;
    }
    if (changed) {
      this.saveCustomRawData();
    }
  },

  broadcastSuppliesUpdated(customCampaigns = null) {
    if (window.AgriSync && typeof window.AgriSync.broadcastEvent === 'function') {
      window.AgriSync.broadcastEvent('SUPPLIES_UPDATED', {
        supply_campaigns: customCampaigns || this.data.supply_campaigns,
        timestamp: Date.now()
      });
    }
  },

  // Safely merge local & remote supply campaigns without ever losing distribution records
  mergeSupplyCampaigns(localList, remoteList) {
    const localArr = Array.isArray(localList) ? localList : [];
    const remoteArr = Array.isArray(remoteList) ? remoteList : [];
    const getTime = (obj) => {
      if (!obj) return 0;
      const t = Date.parse(obj.updated_at || obj.received_at || obj.created_at || '');
      return isFinite(t) ? t : 0;
    };
    const getDistTime = (d) => {
      if (!d || typeof d !== 'object') return 0;
      const t = Date.parse(d.updated_at || d.received_at || '');
      return isFinite(t) ? t : 0;
    };
    const getDefaultRows = (id) => {
      if (id === 'camp_baotieu_antrach' && typeof this.getExactBaoTieuRows === 'function') {
        return this.getExactBaoTieuRows();
      }
      if (id === 'camp_hg383_dx2627' && typeof this.getExactHG383Rows === 'function') {
        return this.getExactHG383Rows();
      }
      return undefined;
    };
    const distEqual = (a, b) => {
      if (!a && !b) return true;
      if (!a || !b) return false;
      return (a.status || 'pending') === (b.status || 'pending') &&
        (a.received_at || null) === (b.received_at || null) &&
        (a.updated_at || null) === (b.updated_at || null) &&
        (a.receiver_name || '') === (b.receiver_name || '') &&
        (a.officer_name || '') === (b.officer_name || '') &&
        (a.note || '') === (b.note || '');
    };
    const pickWinningDist = (localD, remoteD) => {
      if (localD && !remoteD) return { val: { ...localD }, winner: 'local' };
      if (!localD && remoteD) return { val: { ...remoteD }, winner: 'remote' };
      const tl = getDistTime(localD);
      const tr = getDistTime(remoteD);
      if (tr > tl) return { val: { ...remoteD }, winner: 'remote' };
      if (tl > tr) return { val: { ...localD }, winner: 'local' };
      // Same timestamp: prefer 'received' so recorded distributions are never lost
      if (localD.status === 'received' && remoteD.status !== 'received') return { val: { ...localD }, winner: 'local' };
      if (remoteD.status === 'received' && localD.status !== 'received') return { val: { ...remoteD }, winner: 'remote' };
      return { val: { ...localD }, winner: 'equal' };
    };

    const localMap = new Map(localArr.map(c => [c.id, c]));
    const remoteMap = new Map(remoteArr.map(c => [c.id, c]));
    const orderedIds = [];
    localArr.forEach(c => { if (c && c.id && !orderedIds.includes(c.id)) orderedIds.push(c.id); });
    remoteArr.forEach(c => { if (c && c.id && !orderedIds.includes(c.id)) orderedIds.push(c.id); });

    let changedLocal = false;
    let localHasNewerData = false;
    const merged = [];

    orderedIds.forEach(id => {
      const l = localMap.get(id);
      const r = remoteMap.get(id);

      if (l && !r) {
        const copy = JSON.parse(JSON.stringify(l));
        if (!Array.isArray(copy.rows)) {
          const defRows = getDefaultRows(id);
          if (defRows) copy.rows = defRows;
        }
        merged.push(copy);
        localHasNewerData = true;
        return;
      }

      if (!l && r) {
        const copy = JSON.parse(JSON.stringify(r));
        if (!Array.isArray(copy.rows)) {
          const defRows = getDefaultRows(id);
          if (defRows) copy.rows = defRows;
        }
        if (!copy.distributions || typeof copy.distributions !== 'object') copy.distributions = {};
        merged.push(copy);
        changedLocal = true;
        return;
      }

      // Both exist -> smart merge metadata/items and per-plot distributions
      const tlCamp = getTime(l);
      const trCamp = getTime(r);
      const metaFromRemote = trCamp > tlCamp;
      const baseMeta = metaFromRemote ? r : l;

      const metaChangedLocal = metaFromRemote && (
        l.name !== r.name ||
        l.season !== r.season ||
        l.location !== r.location ||
        l.signer_left !== r.signer_left ||
        l.signer_right !== r.signer_right ||
        JSON.stringify(l.zones || []) !== JSON.stringify(r.zones || []) ||
        JSON.stringify(l.items || []) !== JSON.stringify(r.items || [])
      );
      if (metaChangedLocal) changedLocal = true;

      if (tlCamp > trCamp) {
        localHasNewerData = true;
      }

      // Merge distributions per plot key
      const lDist = (l.distributions && typeof l.distributions === 'object') ? l.distributions : {};
      const rDist = (r.distributions && typeof r.distributions === 'object') ? r.distributions : {};
      const allKeys = new Set([...Object.keys(lDist), ...Object.keys(rDist)]);
      const mergedDist = {};

      allKeys.forEach(k => {
        const ld = lDist[k];
        const rd = rDist[k];
        const res = pickWinningDist(ld, rd);
        mergedDist[k] = res.val;
        if (res.winner === 'remote' && !distEqual(ld, rd)) {
          changedLocal = true;
        } else if (res.winner === 'local' && !distEqual(ld, rd)) {
          localHasNewerData = true;
        }
      });

      const mergedRows = Array.isArray(l.rows) && l.rows.length > 0
        ? l.rows
        : (Array.isArray(r.rows) && r.rows.length > 0 ? r.rows : getDefaultRows(id));

      const bestUpdated = (trCamp >= tlCamp ? (r.updated_at || l.updated_at) : (l.updated_at || r.updated_at)) || null;
      const out = {
        id: id,
        name: baseMeta.name || l.name || r.name || 'Đợt cấp phát',
        season: baseMeta.season || l.season || r.season || '',
        location: baseMeta.location || l.location || r.location || '',
        zones: Array.isArray(baseMeta.zones) ? [...baseMeta.zones] : (Array.isArray(l.zones) ? [...l.zones] : []),
        signer_left: baseMeta.signer_left || l.signer_left || r.signer_left || '',
        signer_right: baseMeta.signer_right || l.signer_right || r.signer_right || '',
        items: Array.isArray(baseMeta.items) ? JSON.parse(JSON.stringify(baseMeta.items)) : (Array.isArray(l.items) ? JSON.parse(JSON.stringify(l.items)) : []),
        distributions: mergedDist,
        created_at: l.created_at || r.created_at || new Date().toISOString()
      };
      if (bestUpdated) out.updated_at = bestUpdated;
      if (Array.isArray(mergedRows) && mergedRows.length > 0) out.rows = mergedRows;

      merged.push(out);
    });

    return {
      campaigns: merged,
      changedLocal: changedLocal,
      localHasNewerData: localHasNewerData
    };
  },

  getSupplyCampaigns() {
    this.ensureSupplyData();
    return this.data.supply_campaigns;
  },

  getSupplyCampaign(id) {
    this.ensureSupplyData();
    return this.data.supply_campaigns.find(c => c.id === id) || null;
  },

  addSupplyCampaign(campaignObj) {
    this.ensureSupplyData();
    const id = campaignObj.id || ('camp_' + Date.now().toString(36) + '_' + Math.random().toString(36).substr(2, 4));
    const nowIso = new Date().toISOString();
    const newCampaign = {
      id: id,
      name: (campaignObj.name || 'Đợt cấp phát mới').trim(),
      season: (campaignObj.season || 'Đông Xuân 2026-2027').trim(),
      location: (campaignObj.location || 'An Trạch').trim(),
      zones: Array.isArray(campaignObj.zones) ? campaignObj.zones : [],
      signer_left: (campaignObj.signer_left || 'ĐẠI DIỆN BND THÔN').trim(),
      signer_right: (campaignObj.signer_right || 'ĐẠI DIỆN HTX HÒA TIẾN 2').trim(),
      items: Array.isArray(campaignObj.items) ? campaignObj.items : [],
      distributions: campaignObj.distributions && typeof campaignObj.distributions === 'object' ? campaignObj.distributions : {},
      created_at: nowIso,
      updated_at: nowIso
    };
    this.data.supply_campaigns.unshift(newCampaign);
    this.persist();
    this.broadcastSuppliesUpdated();
    return newCampaign;
  },

  updateSupplyCampaign(id, updatedObj) {
    this.ensureSupplyData();
    const idx = this.data.supply_campaigns.findIndex(c => c.id === id);
    if (idx === -1) return null;
    const existing = this.data.supply_campaigns[idx];
    this.data.supply_campaigns[idx] = {
      ...existing,
      ...updatedObj,
      id: existing.id,
      name: updatedObj.name !== undefined ? updatedObj.name.trim() : existing.name,
      season: updatedObj.season !== undefined ? updatedObj.season.trim() : existing.season,
      location: updatedObj.location !== undefined ? updatedObj.location.trim() : existing.location,
      signer_left: updatedObj.signer_left !== undefined ? updatedObj.signer_left.trim() : existing.signer_left,
      signer_right: updatedObj.signer_right !== undefined ? updatedObj.signer_right.trim() : existing.signer_right,
      zones: Array.isArray(updatedObj.zones) ? updatedObj.zones : existing.zones,
      updated_at: new Date().toISOString()
    };
    this.persist();
    this.broadcastSuppliesUpdated();
    return this.data.supply_campaigns[idx];
  },

  deleteSupplyCampaign(id) {
    this.ensureSupplyData();
    const initialLen = this.data.supply_campaigns.length;
    this.data.supply_campaigns = this.data.supply_campaigns.filter(c => c.id !== id);
    if (this.data.supply_campaigns.length !== initialLen) {
      this.persist();
      if (window.AgriSync && typeof window.AgriSync.broadcastEvent === 'function') {
        window.AgriSync.broadcastEvent('SUPPLY_CAMPAIGN_DELETED', {
          id: id,
          timestamp: Date.now()
        });
      }
      return true;
    }
    return false;
  },

  duplicateSupplyCampaign(id) {
    const src = this.getSupplyCampaign(id);
    if (!src) return null;
    const nowIso = new Date().toISOString();
    const copy = JSON.parse(JSON.stringify(src));
    copy.id = 'camp_' + Date.now().toString(36) + '_' + Math.random().toString(36).substr(2, 4);
    copy.name = `${src.name} (Bản sao)`;
    copy.items = (copy.items || []).map((it, i) => ({
      ...it,
      id: 'sup_' + Date.now().toString(36) + '_' + i + '_' + Math.random().toString(36).substr(2, 3),
      actual_issued: null
    }));
    copy.distributions = {};
    copy.created_at = nowIso;
    copy.updated_at = nowIso;
    this.data.supply_campaigns.unshift(copy);
    this.persist();
    this.broadcastSuppliesUpdated();
    return copy;
  },

  addSupplyItem(campaignId, itemObj) {
    const camp = this.getSupplyCampaign(campaignId);
    if (!camp) return null;
    if (!Array.isArray(camp.items)) camp.items = [];
    const newItem = {
      id: itemObj.id || ('sup_' + Date.now().toString(36) + '_' + Math.random().toString(36).substr(2, 4)),
      name: (itemObj.name || 'Vật tư mới').trim(),
      rate_per_sao: parseFloat(itemObj.rate_per_sao) || 0,
      unit: (itemObj.unit || 'kg').trim(),
      unit_price: parseFloat(itemObj.unit_price) || 0,
      decimals: itemObj.decimals === 1 || String(itemObj.decimals) === '1' ? 1 : 0,
      actual_issued: itemObj.actual_issued === '' || itemObj.actual_issued == null ? null : parseFloat(itemObj.actual_issued),
      is_active: itemObj.is_active !== undefined ? Boolean(itemObj.is_active) : true
    };
    if (isNaN(newItem.actual_issued)) newItem.actual_issued = null;
    camp.items.push(newItem);
    camp.updated_at = new Date().toISOString();
    this.persist();
    this.broadcastSuppliesUpdated();
    return newItem;
  },

  updateSupplyItem(campaignId, itemId, updatedObj) {
    const camp = this.getSupplyCampaign(campaignId);
    if (!camp || !Array.isArray(camp.items)) return null;
    const idx = camp.items.findIndex(it => it.id === itemId);
    if (idx === -1) return null;
    const existing = camp.items[idx];
    let actualVal = existing.actual_issued;
    if (updatedObj.actual_issued !== undefined) {
      if (updatedObj.actual_issued === '' || updatedObj.actual_issued === null) {
        actualVal = null;
      } else {
        const parsed = parseFloat(updatedObj.actual_issued);
        actualVal = isNaN(parsed) ? null : parsed;
      }
    }
    camp.items[idx] = {
      ...existing,
      ...updatedObj,
      id: existing.id,
      name: updatedObj.name !== undefined ? updatedObj.name.trim() : existing.name,
      rate_per_sao: updatedObj.rate_per_sao !== undefined ? (parseFloat(updatedObj.rate_per_sao) || 0) : existing.rate_per_sao,
      unit: updatedObj.unit !== undefined ? updatedObj.unit.trim() : existing.unit,
      unit_price: updatedObj.unit_price !== undefined ? (parseFloat(updatedObj.unit_price) || 0) : existing.unit_price,
      decimals: updatedObj.decimals !== undefined ? (Number(updatedObj.decimals) === 1 ? 1 : 0) : existing.decimals,
      actual_issued: actualVal,
      is_active: updatedObj.is_active !== undefined ? Boolean(updatedObj.is_active) : existing.is_active
    };
    camp.updated_at = new Date().toISOString();
    this.persist();
    this.broadcastSuppliesUpdated();
    return camp.items[idx];
  },

  deleteSupplyItem(campaignId, itemId) {
    const camp = this.getSupplyCampaign(campaignId);
    if (!camp || !Array.isArray(camp.items)) return false;
    const initialLen = camp.items.length;
    camp.items = camp.items.filter(it => it.id !== itemId);
    if (camp.items.length !== initialLen) {
      camp.updated_at = new Date().toISOString();
      this.persist();
      this.broadcastSuppliesUpdated();
      return true;
    }
    return false;
  },

  toggleSupplyItem(campaignId, itemId) {
    const camp = this.getSupplyCampaign(campaignId);
    if (!camp || !Array.isArray(camp.items)) return null;
    const item = camp.items.find(it => it.id === itemId);
    if (!item) return null;
    item.is_active = !item.is_active;
    camp.updated_at = new Date().toISOString();
    this.persist();
    this.broadcastSuppliesUpdated();
    return item.is_active;
  },

  updateSupplyActualIssued(campaignId, itemId, actualQty) {
    return this.updateSupplyItem(campaignId, itemId, {
      actual_issued: (actualQty === '' || actualQty == null) ? null : actualQty
    });
  },

  setSupplyDistribution(campaignId, plotIds, status, meta = {}) {
    const camp = this.getSupplyCampaign(campaignId);
    if (!camp) return false;
    if (!camp.distributions || typeof camp.distributions !== 'object') {
      camp.distributions = {};
    }
    const ids = Array.isArray(plotIds) ? plotIds : [plotIds];
    const nowIso = new Date().toISOString();
    ids.forEach(pid => {
      const key = String(pid);
      if (status === 'received') {
        camp.distributions[key] = {
          status: 'received',
          received_at: meta.received_at || nowIso,
          updated_at: nowIso,
          receiver_name: meta.receiver_name || '',
          officer_name: meta.officer_name || '',
          note: meta.note || ''
        };
      } else {
        camp.distributions[key] = {
          status: 'pending',
          received_at: null,
          updated_at: nowIso,
          receiver_name: '',
          officer_name: meta.officer_name || '',
          note: meta.note || ''
        };
      }
    });
    camp.updated_at = nowIso;
    this.persist();
    this.broadcastSuppliesUpdated();
    return true;
  },

  calculateSupplyRow(areaM2, activeItems) {
    const area = parseFloat(areaM2) || 0;
    const items = Array.isArray(activeItems) ? activeItems : [];
    let totalAmount = 0;
    const breakdown = items.map(it => {
      const rate = parseFloat(it.rate_per_sao) || 0;
      const price = parseFloat(it.unit_price) || 0;
      const decimals = Number(it.decimals) === 1 ? 1 : 0;
      const qtyExact = (rate / 500) * area;
      const qtyDisplay = Number(qtyExact.toFixed(decimals));
      const amount = Math.round(qtyExact * price);
      totalAmount += amount;
      return {
        id: it.id,
        name: it.name,
        unit: it.unit || 'kg',
        decimals: decimals,
        qty_exact: qtyExact,
        qty_display: qtyDisplay,
        amount: amount
      };
    });
    return {
      breakdown: breakdown,
      total_amount: totalAmount
    };
  },

  // =========================================================================
  // GIS ZONES CANONICAL IDs, CLOUD RECORD BUILDER & SMART MERGE
  // =========================================================================
  getZoneCanonicalId(featureOrName) {
    if (featureOrName && typeof featureOrName === 'object') {
      if (featureOrName.id && String(featureOrName.id).trim()) {
        return String(featureOrName.id).trim();
      }
      featureOrName = featureOrName.properties && featureOrName.properties.name;
    }
    const raw = String(featureOrName || '').trim();
    if (!raw) return 'zone_unnamed';
    const slug = raw
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
    return 'zone_' + (slug || 'unnamed');
  },

  ensureGisIds() {
    if (this.geoJson && Array.isArray(this.geoJson.features)) {
      this.geoJson.features.forEach(f => {
        if (!f) return;
        f.id = this.getZoneCanonicalId(f);
      });
    }
    if (this.data && (!this.data.gis_deleted_zones || typeof this.data.gis_deleted_zones !== 'object')) {
      this.data.gis_deleted_zones = {};
    }
  },

  getCurrentActorLabel() {
    const auth = (typeof AgriAuth !== 'undefined' && AgriAuth) || (typeof window !== 'undefined' && window.AgriAuth);
    if (auth && auth.currentUser) {
      const u = auth.currentUser;
      return `${u.fullname || u.username} (@${u.username})`;
    }
    return 'Hệ thống';
  },

  buildGisZoneRecord(feature, plots = null, isDeleted = false) {
    if (!feature) return null;
    const props = feature.properties || {};
    const name = String(props.name || '').trim() || 'Chưa đặt tên';
    const id = this.getZoneCanonicalId(feature);
    const zonePlots = Array.isArray(plots)
      ? plots
      : (isDeleted ? [] : this.findPlotsByZone(name));
    return {
      id,
      name,
      properties: JSON.parse(JSON.stringify(props)),
      geometry: feature.geometry ? JSON.parse(JSON.stringify(feature.geometry)) : { type: 'Polygon', coordinates: [] },
      plots: JSON.parse(JSON.stringify(zonePlots || [])),
      is_deleted: Boolean(isDeleted),
      updated_by: props.updated_by || this.getCurrentActorLabel(),
      updated_at: props.updated_at || new Date().toISOString()
    };
  },

  getDirtyGisZoneRecords() {
    this.ensureGisIds();
    const records = [];
    const features = (this.geoJson && Array.isArray(this.geoJson.features)) ? this.geoJson.features : [];
    const baseFeatures = (typeof window !== 'undefined' && window.AGRI_GEOJSON_DATA && Array.isArray(window.AGRI_GEOJSON_DATA.features))
      ? window.AGRI_GEOJSON_DATA.features
      : [];
    const baseMap = new Map();
    baseFeatures.forEach(bf => {
      const bid = this.getZoneCanonicalId(bf);
      baseMap.set(bid, bf);
    });

    features.forEach(f => {
      if (!f || !f.properties) return;
      const id = this.getZoneCanonicalId(f);
      const base = baseMap.get(id);
      const hasTimestamp = Boolean(f.properties.updated_at);
      const isNew = !base;
      const geomChanged = base && JSON.stringify(base.geometry) !== JSON.stringify(f.geometry);
      const propsChanged = base && (
        (base.properties?.name || '') !== (f.properties?.name || '') ||
        Number(base.properties?.tong_dt || 0) !== Number(f.properties?.tong_dt || 0) ||
        Number(base.properties?.so_thua || 0) !== Number(f.properties?.so_thua || 0)
      );
      if (hasTimestamp || isNew || geomChanged || propsChanged) {
        const rec = this.buildGisZoneRecord(f);
        if (rec) records.push(rec);
      }
    });

    const tombstones = (this.data && this.data.gis_deleted_zones) || {};
    Object.values(tombstones).forEach(ts => {
      if (!ts || !ts.id) return;
      records.push({
        id: String(ts.id),
        name: String(ts.name || ts.id),
        properties: { name: ts.name || ts.id, updated_at: ts.updated_at, updated_by: ts.updated_by || 'Hệ thống' },
        geometry: ts.geometry || { type: 'Polygon', coordinates: [] },
        plots: [],
        is_deleted: true,
        updated_by: ts.updated_by || 'Hệ thống',
        updated_at: ts.updated_at || new Date().toISOString()
      });
    });

    return records;
  },

  mergeGisZones(remoteRecords) {
    if (!Array.isArray(remoteRecords) || remoteRecords.length === 0) {
      return { changedLocal: false, updatedZones: [] };
    }
    this.ensureGisIds();
    if (!this.geoJson) this.geoJson = { type: 'FeatureCollection', features: [] };
    if (!Array.isArray(this.geoJson.features)) this.geoJson.features = [];
    if (!this.data) this.data = {};
    if (!Array.isArray(this.data.plots)) this.data.plots = [];
    if (!this.data.gis_deleted_zones || typeof this.data.gis_deleted_zones !== 'object') {
      this.data.gis_deleted_zones = {};
    }

    const parseTs = (val) => {
      if (!val) return 0;
      const t = Date.parse(val);
      return isFinite(t) ? t : 0;
    };

    let changedLocal = false;
    const updatedZones = [];

    remoteRecords.forEach(r => {
      if (!r || (!r.id && !r.name)) return;
      const recId = String(r.id || this.getZoneCanonicalId(r.name)).trim();
      const recName = String(r.name || (r.properties && r.properties.name) || '').trim();
      const normName = recName.toLowerCase();
      const rTs = parseTs(r.updated_at);

      const fIdx = this.geoJson.features.findIndex(f => {
        if (!f) return false;
        const fid = this.getZoneCanonicalId(f);
        const fname = String(f.properties?.name || '').toLowerCase().trim();
        return fid === recId || (normName && fname === normName);
      });

      const localFeature = fIdx >= 0 ? this.geoJson.features[fIdx] : null;
      const localTs = parseTs(localFeature?.properties?.updated_at);
      const localTomb = this.data.gis_deleted_zones[recId];
      const localTombTs = parseTs(localTomb?.updated_at);

      if (r.is_deleted) {
        if (localTs > rTs) return; // local edit is newer than remote delete
        if (localTomb && localTombTs >= rTs && fIdx === -1) return;
        if (fIdx >= 0) {
          this.geoJson.features.splice(fIdx, 1);
          changedLocal = true;
        }
        const beforePlots = this.data.plots.length;
        if (normName) {
          this.data.plots = this.data.plots.filter(p => String(p.xu_dong || '').toLowerCase().trim() !== normName);
        }
        if (this.data.plots.length !== beforePlots) changedLocal = true;
        this.data.gis_deleted_zones[recId] = {
          id: recId,
          name: recName,
          geometry: r.geometry || localFeature?.geometry || { type: 'Polygon', coordinates: [] },
          updated_by: r.updated_by || 'Hệ thống',
          updated_at: r.updated_at || new Date().toISOString()
        };
        updatedZones.push(recName || recId);
        return;
      }

      // Remote upsert (not deleted)
      if (localTomb && localTombTs > rTs) return; // local delete is newer
      if (localFeature && rTs <= localTs) return; // local version is equal or newer

      const mergedProps = {
        ...(r.properties && typeof r.properties === 'object' ? JSON.parse(JSON.stringify(r.properties)) : {}),
        name: recName || (localFeature?.properties?.name) || 'Chưa đặt tên',
        updated_at: r.updated_at || new Date().toISOString(),
        updated_by: r.updated_by || 'Hệ thống'
      };
      const newFeature = {
        type: 'Feature',
        id: recId,
        properties: mergedProps,
        geometry: r.geometry ? JSON.parse(JSON.stringify(r.geometry)) : (localFeature?.geometry || { type: 'Polygon', coordinates: [] })
      };

      if (fIdx >= 0) {
        this.geoJson.features[fIdx] = newFeature;
      } else {
        this.geoJson.features.unshift(newFeature);
      }

      if (this.data.gis_deleted_zones[recId]) {
        delete this.data.gis_deleted_zones[recId];
      }

      if (Array.isArray(r.plots)) {
        const oldNameNorm = String(localFeature?.properties?.name || recName).toLowerCase().trim();
        this.data.plots = this.data.plots.filter(p => {
          const pn = String(p.xu_dong || '').toLowerCase().trim();
          return pn !== normName && pn !== oldNameNorm;
        });
        if (r.plots.length > 0) {
          this.data.plots.push(...JSON.parse(JSON.stringify(r.plots)));
        }
      }

      changedLocal = true;
      updatedZones.push(mergedProps.name);
    });

    if (changedLocal) {
      this.recalculateFarmers();
      this.recalculateZones();
      this.recalculateKPIs();
      try {
        localStorage.setItem('agrigis_custom_geojson', JSON.stringify(this.geoJson));
      } catch (e) {}
      this.saveCustomRawData();
    }

    return { changedLocal, updatedZones };
  },

  syncZonePlotsByName(zoneName) {
    if (!zoneName) return null;
    this.ensureGisIds();
    const norm = String(zoneName).toLowerCase().trim();
    if (!this.geoJson || !Array.isArray(this.geoJson.features)) return null;
    const f = this.geoJson.features.find(item => String(item?.properties?.name || '').toLowerCase().trim() === norm);
    if (!f) return null;

    const zonePlots = this.findPlotsByZone(zoneName);
    const totalArea = zonePlots.reduce((s, p) => s + (parseFloat(p.tong_dt) || 0), 0);
    const totalQ1 = zonePlots.reduce((s, p) => s + (parseFloat(p.quy_1) || 0), 0);
    const totalQ2 = zonePlots.reduce((s, p) => s + (parseFloat(p.quy_2) || 0), 0);
    const uniqueFarmers = new Set(zonePlots.map(p => (p.ho_sx || '').trim().toLowerCase()).filter(Boolean)).size;
    const uniqueOwners = new Set(zonePlots.map(p => (p.chu_ruong || '').trim().toLowerCase()).filter(Boolean)).size;

    f.id = this.getZoneCanonicalId(f);
    if (zonePlots.length > 0) {
      f.properties.tong_dt = totalArea;
      f.properties.dt_ha = Number((totalArea / 10000).toFixed(2));
      f.properties.quy_1 = totalQ1;
      f.properties.quy_2 = totalQ2;
      f.properties.so_thua = zonePlots.length;
      f.properties.so_ho = uniqueFarmers || 1;
      f.properties.so_chu = uniqueOwners || 1;
    } else {
      f.properties.so_thua = 0;
      f.properties.so_ho = 0;
    }
    f.properties.updated_at = new Date().toISOString();
    f.properties.updated_by = this.getCurrentActorLabel();

    try {
      localStorage.setItem('agrigis_custom_geojson', JSON.stringify(this.geoJson));
    } catch (e) {}

    const zoneRecord = this.buildGisZoneRecord(f, zonePlots, false);
    if (window.AgriSync && typeof AgriSync.broadcastEvent === 'function' && zoneRecord) {
      AgriSync.broadcastEvent('ZONE_UPDATED', {
        zoneRecord,
        zoneName: f.properties.name,
        plots: zonePlots,
        timestamp: Date.now()
      });
    }
    return zoneRecord;
  },

  syncImportedZones(newFeatures) {
    if (!Array.isArray(newFeatures) || newFeatures.length === 0) return [];
    this.ensureGisIds();
    const nowIso = new Date().toISOString();
    const actor = this.getCurrentActorLabel();
    const zoneRecords = [];

    newFeatures.forEach(f => {
      if (!f) return;
      if (!f.properties) f.properties = {};
      f.id = this.getZoneCanonicalId(f);
      f.properties.updated_at = nowIso;
      f.properties.updated_by = actor;
      const rec = this.buildGisZoneRecord(f, [], false);
      if (rec) zoneRecords.push(rec);
    });

    try {
      localStorage.setItem('agrigis_custom_geojson', JSON.stringify(this.geoJson));
    } catch (e) {}
    this.saveCustomRawData();

    if (window.AgriSync && typeof AgriSync.broadcastEvent === 'function' && zoneRecords.length > 0) {
      AgriSync.broadcastEvent('GIS_ZONES_BATCH_UPDATED', {
        zoneRecords,
        timestamp: Date.now()
      });
    }
    return zoneRecords;
  },

  // Save current state to localStorage and re-sync metrics
  syncAndPersist(newGeoJSON, zoneName, zonePlots) {
    if (newGeoJSON) {
      this.geoJson = newGeoJSON;
    }
    this.ensureGisIds();

    const nowIso = new Date().toISOString();
    const actor = this.getCurrentActorLabel();
    const norm = String(zoneName || '').toLowerCase().trim();
    let targetFeature = null;
    if (this.geoJson && Array.isArray(this.geoJson.features) && norm) {
      targetFeature = this.geoJson.features.find(f => String(f?.properties?.name || '').toLowerCase().trim() === norm);
      if (targetFeature) {
        if (!targetFeature.properties) targetFeature.properties = {};
        targetFeature.id = this.getZoneCanonicalId(targetFeature);
        targetFeature.properties.updated_at = nowIso;
        targetFeature.properties.updated_by = actor;
      }
    }

    if (this.geoJson) {
      try {
        localStorage.setItem('agrigis_custom_geojson', JSON.stringify(this.geoJson));
      } catch (e) {}
    }

    if (zoneName && Array.isArray(zonePlots)) {
      // 1. Remove old plots for this zone and add updated plots
      const otherPlots = this.data.plots.filter(p => p.xu_dong.toLowerCase().trim() !== norm);
      this.data.plots = [...otherPlots, ...zonePlots];

      // 2. Re-calculate Farmers summary
      this.recalculateFarmers();

      // 3. Re-calculate Zones summary
      this.recalculateZones();

      // 4. Re-calculate KPIs
      this.recalculateKPIs();

      // 5. Persist to localStorage
      this.saveCustomRawData();
    }

    const zoneRecord = targetFeature ? this.buildGisZoneRecord(targetFeature, zonePlots, false) : null;
    if (zoneRecord && this.data && this.data.gis_deleted_zones && this.data.gis_deleted_zones[zoneRecord.id]) {
      delete this.data.gis_deleted_zones[zoneRecord.id];
      this.saveCustomRawData();
    }

    // 6. Broadcast lightweight per-zone record to all other devices & Supabase Cloud
    if (window.AgriSync && AgriSync.broadcastEvent) {
      AgriSync.broadcastEvent('ZONE_UPDATED', {
        zoneRecord,
        zoneName: zoneName,
        plots: zonePlots,
        timestamp: Date.now()
      });
    }

    console.log('AgriData synced successfully:', {
      totalPlots: this.data.plots.length,
      totalFarmers: this.data.farmers.length,
      totalZones: this.data.zones.length
    });
  },

  // Delete a zone and its plots
  deleteZoneAndPlots(zoneName) {
    if (!zoneName) return;
    this.ensureGisIds();
    const norm = String(zoneName).toLowerCase().trim();
    const nowIso = new Date().toISOString();
    const actor = this.getCurrentActorLabel();

    // 0. Capture canonical ID & geometry BEFORE deleting for soft-delete tombstone
    let deletedFeature = null;
    if (this.geoJson && Array.isArray(this.geoJson.features)) {
      deletedFeature = this.geoJson.features.find(f => String(f?.properties?.name || '').toLowerCase().trim() === norm) || null;
    }
    const deletedId = deletedFeature ? this.getZoneCanonicalId(deletedFeature) : this.getZoneCanonicalId(zoneName);
    const tombstoneRecord = {
      id: deletedId,
      name: deletedFeature?.properties?.name || zoneName,
      properties: {
        ...(deletedFeature?.properties || {}),
        name: deletedFeature?.properties?.name || zoneName,
        updated_at: nowIso,
        updated_by: actor
      },
      geometry: deletedFeature?.geometry ? JSON.parse(JSON.stringify(deletedFeature.geometry)) : { type: 'Polygon', coordinates: [] },
      plots: [],
      is_deleted: true,
      updated_by: actor,
      updated_at: nowIso
    };

    if (!this.data.gis_deleted_zones || typeof this.data.gis_deleted_zones !== 'object') {
      this.data.gis_deleted_zones = {};
    }
    this.data.gis_deleted_zones[deletedId] = {
      id: deletedId,
      name: tombstoneRecord.name,
      geometry: tombstoneRecord.geometry,
      updated_by: actor,
      updated_at: nowIso
    };

    // 1. Remove from plots
    this.data.plots = this.data.plots.filter(p => p.xu_dong.toLowerCase().trim() !== norm);

    // 2. Remove from geoJson
    if (this.geoJson && this.geoJson.features) {
      this.geoJson.features = this.geoJson.features.filter(f => f.properties.name.toLowerCase().trim() !== norm);
      try {
        localStorage.setItem('agrigis_custom_geojson', JSON.stringify(this.geoJson));
      } catch (e) {}
    }

    // 3. Recalculate
    this.recalculateFarmers();
    this.recalculateZones();
    this.recalculateKPIs();

    // 4. Persist
    this.saveCustomRawData();

    // 5. Broadcast deletion tombstone to all devices & Supabase Cloud
    if (window.AgriSync && AgriSync.broadcastEvent) {
      AgriSync.broadcastEvent('ZONE_DELETED', {
        zoneRecord: tombstoneRecord,
        zoneName: tombstoneRecord.name,
        timestamp: Date.now()
      });
    }
  },

  // Save raw data to localStorage for offline persistence
  saveCustomRawData() {
    if (this.data) {
      try {
        localStorage.setItem('agrigis_custom_raw_data', JSON.stringify(this.data));
      } catch (e) {
        console.warn('Failed to save to localStorage:', e);
      }
    }
  },

  // Helper recalculations
  recalculateFarmers() {
    const map = new Map();
    this.data.plots.forEach(p => {
      const name = p.ho_sx ? p.ho_sx.trim() : 'Chưa rõ';
      if (!map.has(name)) {
        map.set(name, {
          name: name,
          so_thua: 0,
          tong_dt: 0,
          quy_1: 0,
          quy_2: 0,
          quy_khac: 0,
          dt_chinh_chu: 0,
          dt_tich_tu: 0,
          dia_chi: p.dia_chi || '',
          dien_thoai: p.dien_thoai || '',
          ngay_sinh: p.ngay_sinh || '',
          nam_sinh: p.nam_sinh || null,
          cccd: p.cccd || '',
          gioi_tinh: p.gioi_tinh || 'Nam',
          xu_dong_list: []
        });
      }
      const f = map.get(name);
      f.so_thua += 1;
      const area = parseFloat(p.tong_dt) || 0;
      f.tong_dt += area;
      f.quy_1 += parseFloat(p.quy_1) || 0;
      f.quy_2 += parseFloat(p.quy_2) || 0;
      f.quy_khac += parseFloat(p.quy_khac) || 0;

      if (p.is_rented) {
        f.dt_tich_tu += area;
      } else {
        f.dt_chinh_chu += area;
      }

      if (p.xu_dong && !f.xu_dong_list.includes(p.xu_dong)) {
        f.xu_dong_list.push(p.xu_dong);
      }
      if (p.dien_thoai && !f.dien_thoai) f.dien_thoai = p.dien_thoai;
      if (p.dia_chi && !f.dia_chi) f.dia_chi = p.dia_chi;
    });

    this.data.farmers = Array.from(map.values()).map(f => ({
      ...f,
      dt_ha: Number((f.tong_dt / 10000).toFixed(2)),
      is_large_scale: f.tong_dt >= 5000,
      scale_category: f.tong_dt >= 10000 ? 'Lớn (> 1 ha)' : (f.tong_dt >= 5000 ? 'Vừa (0.5 - 1 ha)' : 'Nhỏ (< 0.5 ha)')
    }));
  },

  recalculateZones() {
    const map = new Map();
    this.data.plots.forEach(p => {
      const name = p.xu_dong ? p.xu_dong.trim() : 'Chưa đặt tên';
      if (!map.has(name)) {
        map.set(name, {
          name: name,
          so_thua: 0,
          tong_dt: 0,
          quy_1: 0,
          quy_2: 0,
          quy_khac: 0,
          to_list: [],
          ho_list: []
        });
      }
      const z = map.get(name);
      z.so_thua += 1;
      const area = parseFloat(p.tong_dt) || 0;
      z.tong_dt += area;
      z.quy_1 += parseFloat(p.quy_1) || 0;
      z.quy_2 += parseFloat(p.quy_2) || 0;
      z.quy_khac += parseFloat(p.quy_khac) || 0;

      if (p.dia_chi && !z.to_list.includes(p.dia_chi)) z.to_list.push(p.dia_chi);
      if (p.ho_sx && !z.ho_list.includes(p.ho_sx)) z.ho_list.push(p.ho_sx);
    });

    this.data.zones = Array.from(map.values()).map(z => ({
      name: z.name,
      so_thua: z.so_thua,
      so_ho: z.ho_list.length,
      tong_dt: z.tong_dt,
      dt_ha: Number((z.tong_dt / 10000).toFixed(2)),
      quy_1: z.quy_1,
      quy_2: z.quy_2,
      quy_khac: z.quy_khac,
      to_list: z.to_list.join(', ') || 'Tổ 1'
    }));
  },

  recalculateKPIs() {
    if (!this.data) return;
    const plots = this.data.plots || [];
    const farmers = this.data.farmers || [];
    const zones = this.data.zones || [];

    const totalArea = plots.reduce((sum, p) => sum + (parseFloat(p.tong_dt) || 0), 0);
    const totalQuy1 = plots.reduce((sum, p) => sum + (parseFloat(p.quy_1) || 0), 0);
    const totalQuy2 = plots.reduce((sum, p) => sum + (parseFloat(p.quy_2) || 0), 0);
    
    // Đất tích tụ/thuê mượn: is_rented = true hoặc Hộ sản xuất khác Chủ ruộng
    const rentedPlots = plots.filter(p => p.is_rented || (p.ho_sx && p.chu_ruong && p.ho_sx.trim().toLowerCase() !== p.chu_ruong.trim().toLowerCase()));
    const rentedArea = rentedPlots.reduce((sum, p) => sum + (parseFloat(p.tong_dt) || 0), 0);
    
    const rentedPct = totalArea > 0 ? Number(((rentedArea / totalArea) * 100).toFixed(1)) : (plots.length > 0 ? Number(((rentedPlots.length / plots.length) * 100).toFixed(1)) : 0);
    const q1Pct = totalArea > 0 ? Number(((totalQuy1 / totalArea) * 100).toFixed(1)) : 0;
    const q2Pct = totalArea > 0 ? Number(((totalQuy2 / totalArea) * 100).toFixed(1)) : 0;
    const totalHa = Number((totalArea / 10000).toFixed(2));
    const avgPlotM2 = plots.length > 0 ? Number((totalArea / plots.length).toFixed(1)) : 0;
    const avgFarmerDt = farmers.length > 0 ? Number((totalArea / farmers.length).toFixed(1)) : 0;
    const avgFarmerPlots = farmers.length > 0 ? Number((plots.length / farmers.length).toFixed(1)) : 0;

    this.data.kpis = {
      // Standard English keys (used by analytics.js, admin.js, etc.)
      total_plots: plots.length,
      total_area_m2: totalArea,
      total_area_ha: totalHa,
      quy_1_m2: totalQuy1,
      quy_1_ha: Number((totalQuy1 / 10000).toFixed(2)),
      quy_1_pct: q1Pct,
      quy_2_m2: totalQuy2,
      quy_2_ha: Number((totalQuy2 / 10000).toFixed(2)),
      quy_2_pct: q2Pct,
      total_farmers: farmers.length,
      total_landowners: new Set(plots.map(p => p.chu_ruong).filter(Boolean)).size,
      total_zones: zones.length,
      rented_plots: rentedPlots.length,
      rented_pct: rentedPct,
      avg_plot_m2: avgPlotM2,
      avg_farmer_dt_m2: avgFarmerDt,
      avg_farmer_plots: avgFarmerPlots,

      // Aliased Vietnamese keys (for backward compatibility)
      tong_dien_tich_m2: totalArea,
      tong_dien_tich_ha: totalHa,
      tong_so_thua: plots.length,
      tong_so_ho: farmers.length,
      tong_so_xu_dong: zones.length,
      dt_tich_tu_m2: rentedArea,
      ty_le_tich_tu: rentedPct
    };
  },

  // Getters
  getKPIs() { return this.data?.kpis || {}; },
  getPlots() { return this.data?.plots || []; },
  getFarmers() { return this.data?.farmers || []; },
  getZones() { return this.data?.zones || []; },
  getAddresses() { return this.data?.addresses || []; },
  getGeoJSON() { return this.geoJson || null; },
  getPayments() { return (this.data && this.data.payments) || {}; },
  getTopAccumulators(limit = 10) {
    const farmers = this.getFarmers();
    return [...farmers]
      .sort((a, b) => (b.tong_dt_m2 || 0) - (a.tong_dt_m2 || 0))
      .slice(0, limit);
  },

  // Find methods
  findFarmer(name) {
    if (!name) return null;
    return this.data?.farmers.find(f => f.name.toLowerCase().trim() === name.toLowerCase().trim()) || null;
  },

  findZone(name) {
    if (!name) return null;
    return this.data?.zones.find(z => z.name.toLowerCase().trim() === name.toLowerCase().trim()) || null;
  },

  findPlotsByFarmer(name) {
    if (!name) return [];
    return this.data?.plots.filter(p => p.ho_sx.toLowerCase().trim() === name.toLowerCase().trim()) || [];
  },

  findPlotsByZone(zoneName) {
    if (!zoneName) return [];
    return this.data?.plots.filter(p => p.xu_dong.toLowerCase().trim() === zoneName.toLowerCase().trim()) || [];
  },

  // Single Plot CRUD operations
  addPlot(plotObj) {
    if (!this.data.plots) this.data.plots = [];
    const newId = plotObj.id || ('plot_' + Date.now() + '_' + Math.random().toString(36).substr(2, 5));
    const newPlot = {
      ...plotObj,
      id: newId,
      stt: String(plotObj.stt || (this.data.plots.length + 1)),
      tong_dt: parseFloat(plotObj.tong_dt) || 0,
      quy_1: parseFloat(plotObj.quy_1) || 0,
      quy_2: parseFloat(plotObj.quy_2) || 0,
      quy_khac: parseFloat(plotObj.quy_khac) || 0,
      is_rented: Boolean(plotObj.is_rented || (plotObj.ho_sx && plotObj.chu_ruong && plotObj.ho_sx.trim().toLowerCase() !== plotObj.chu_ruong.trim().toLowerCase()))
    };
    this.data.plots.push(newPlot);
    this.recalculateFarmers();
    this.recalculateZones();
    this.recalculateKPIs();
    this.persist();
    if (newPlot.xu_dong) {
      this.syncZonePlotsByName(newPlot.xu_dong);
    }
    return newPlot;
  },

  updatePlot(plotId, updatedObj) {
    const idx = this.data.plots.findIndex(p => p.id === plotId || p.stt === String(plotId));
    if (idx === -1) return false;
    const existing = this.data.plots[idx];
    const oldZoneName = existing.xu_dong;
    const isRented = updatedObj.is_rented !== undefined 
      ? Boolean(updatedObj.is_rented) 
      : (updatedObj.ho_sx && updatedObj.chu_ruong && updatedObj.ho_sx.trim().toLowerCase() !== updatedObj.chu_ruong.trim().toLowerCase());

    this.data.plots[idx] = {
      ...existing,
      ...updatedObj,
      tong_dt: parseFloat(updatedObj.tong_dt !== undefined ? updatedObj.tong_dt : existing.tong_dt) || 0,
      quy_1: parseFloat(updatedObj.quy_1 !== undefined ? updatedObj.quy_1 : existing.quy_1) || 0,
      quy_2: parseFloat(updatedObj.quy_2 !== undefined ? updatedObj.quy_2 : existing.quy_2) || 0,
      quy_khac: parseFloat(updatedObj.quy_khac !== undefined ? updatedObj.quy_khac : existing.quy_khac) || 0,
      is_rented: isRented
    };

    this.recalculateFarmers();
    this.recalculateZones();
    this.recalculateKPIs();
    this.persist();
    const newZoneName = this.data.plots[idx].xu_dong;
    if (oldZoneName && oldZoneName !== newZoneName) {
      this.syncZonePlotsByName(oldZoneName);
    }
    if (newZoneName) {
      this.syncZonePlotsByName(newZoneName);
    }
    return true;
  },

  deletePlot(plotId) {
    const target = this.data.plots.find(p => p.id === plotId || p.stt === String(plotId));
    const oldZoneName = target ? target.xu_dong : null;
    const initialLen = this.data.plots.length;
    this.data.plots = this.data.plots.filter(p => p.id !== plotId && p.stt !== String(plotId));
    if (this.data.plots.length !== initialLen) {
      this.recalculateFarmers();
      this.recalculateZones();
      this.recalculateKPIs();
      this.persist();
      if (oldZoneName) {
        this.syncZonePlotsByName(oldZoneName);
      }
      return true;
    }
    return false;
  },

  // Farmer CRUD Operations
  addFarmer(farmerObj) {
    if (!this.data.farmers) this.data.farmers = [];
    const name = farmerObj.name.trim();
    let f = this.findFarmer(name);
    if (!f) {
      f = {
        name: name,
        dia_chi: farmerObj.dia_chi || 'Tổ 1',
        dien_thoai: farmerObj.dien_thoai || '',
        cccd: farmerObj.cccd || '',
        ngay_sinh: farmerObj.ngay_sinh || '',
        nam_sinh: farmerObj.nam_sinh || null,
        gioi_tinh: farmerObj.gioi_tinh || 'Nam',
        so_thua: 0,
        tong_dt: 0,
        dt_ha: 0,
        quy_1: 0,
        quy_2: 0,
        quy_khac: 0,
        dt_chinh_chu: 0,
        dt_tich_tu: 0,
        so_thua_chinh_chu: 0,
        so_thua_thue: 0,
        xu_dong_list: []
      };
      this.data.farmers.push(f);
    } else {
      Object.assign(f, farmerObj);
    }
    this.recalculateKPIs();
    this.persist();
    return f;
  },

  updateFarmer(oldName, updatedObj) {
    const newName = updatedObj.name ? updatedObj.name.trim() : oldName;
    const f = this.findFarmer(oldName);
    if (f) {
      f.name = newName;
      if (updatedObj.dia_chi !== undefined) f.dia_chi = updatedObj.dia_chi;
      if (updatedObj.dien_thoai !== undefined) f.dien_thoai = updatedObj.dien_thoai;
      if (updatedObj.cccd !== undefined) f.cccd = updatedObj.cccd;
      if (updatedObj.ngay_sinh !== undefined) f.ngay_sinh = updatedObj.ngay_sinh;
      if (updatedObj.gioi_tinh !== undefined) f.gioi_tinh = updatedObj.gioi_tinh;
    }

    // Update matching plots if name or contact changed
    if (oldName !== newName || updatedObj.dien_thoai || updatedObj.dia_chi) {
      this.data.plots.forEach(p => {
        if (p.ho_sx && p.ho_sx.trim().toLowerCase() === oldName.trim().toLowerCase()) {
          p.ho_sx = newName;
          if (updatedObj.dien_thoai) p.dien_thoai = updatedObj.dien_thoai;
          if (updatedObj.dia_chi) p.dia_chi = updatedObj.dia_chi;
        }
      });
      this.recalculateFarmers();
      this.recalculateZones();
      this.recalculateKPIs();
    }
    this.persist();
    return true;
  },

  deleteFarmer(farmerName) {
    const f = this.findFarmer(farmerName);
    if (!f) return false;

    this.data.plots = this.data.plots.filter(p => p.ho_sx.trim().toLowerCase() !== farmerName.trim().toLowerCase());
    this.recalculateFarmers();
    this.recalculateZones();
    this.recalculateKPIs();
    this.persist();
    return true;
  },

  // Service Items & Fee Management Methods
  getServiceItems() {
    this.ensureServiceItems();
    return this.data.service_items;
  },

  addServiceItem(itemObj) {
    this.ensureServiceItems();
    const id = itemObj.id || ('fee_' + Date.now().toString(36) + '_' + Math.random().toString(36).substr(2, 4));
    const priceM2 = parseFloat(itemObj.price_m2) || 0;
    const priceSao = parseFloat(itemObj.price_sao) || (priceM2 * 500);

    const newItem = {
      id: id,
      name: itemObj.name.trim(),
      unit: itemObj.unit || 'm²',
      price_m2: priceM2,
      price_sao: priceSao,
      is_active: itemObj.is_active !== undefined ? Boolean(itemObj.is_active) : true,
      description: itemObj.description || ''
    };

    this.data.service_items.push(newItem);
    this.persist();
    return newItem;
  },

  updateServiceItem(itemId, updatedObj) {
    this.ensureServiceItems();
    const idx = this.data.service_items.findIndex(s => s.id === itemId);
    if (idx === -1) return false;

    const existing = this.data.service_items[idx];
    const priceM2 = updatedObj.price_m2 !== undefined ? parseFloat(updatedObj.price_m2) : existing.price_m2;
    const priceSao = updatedObj.price_sao !== undefined ? parseFloat(updatedObj.price_sao) : (priceM2 * 500);

    this.data.service_items[idx] = {
      ...existing,
      ...updatedObj,
      name: updatedObj.name ? updatedObj.name.trim() : existing.name,
      price_m2: priceM2,
      price_sao: priceSao,
      is_active: updatedObj.is_active !== undefined ? Boolean(updatedObj.is_active) : existing.is_active
    };

    this.persist();
    return true;
  },

  deleteServiceItem(itemId) {
    this.ensureServiceItems();
    const initialLen = this.data.service_items.length;
    this.data.service_items = this.data.service_items.filter(s => s.id !== itemId);
    if (this.data.service_items.length !== initialLen) {
      this.persist();
      return true;
    }
    return false;
  },

  toggleServiceItem(itemId) {
    this.ensureServiceItems();
    const item = this.data.service_items.find(s => s.id === itemId);
    if (!item) return false;
    item.is_active = !item.is_active;
    this.persist();
    return item.is_active;
  },

  // Calculate dynamic fees for a given farmer
  calculateFarmerFees(farmer) {
    this.ensureServiceItems();
    const area = parseFloat(farmer.tong_dt) || 0;
    const breakdown = [];
    let total = 0;

    this.data.service_items.forEach(item => {
      if (item.is_active) {
        const itemAmount = Math.round(area * (item.price_m2 || 0));
        breakdown.push({
          id: item.id,
          name: item.name,
          unit: item.unit,
          price_m2: item.price_m2,
          price_sao: item.price_sao,
          amount: itemAmount
        });
        total += itemAmount;
      }
    });

    const paymentInfo = (this.data.payments && this.data.payments[farmer.name]) || { status: 'unpaid', paid_date: null, note: '' };

    return {
      farmer_name: farmer.name,
      area: area,
      sao: (area / 500),
      breakdown: breakdown,
      total: total,
      payment: paymentInfo
    };
  },

  setFarmerPaymentStatus(farmerName, status, note = '') {
    this.ensureServiceItems();
    if (!this.data.payments) this.data.payments = {};
    this.data.payments[farmerName] = {
      status: status,
      paid_date: status === 'paid' ? new Date().toISOString() : null,
      note: note
    };
    this.persist();
    return true;
  },

  // =========================================================================
  // PURCHASING & WEIGHING SESSIONS CRUD (PHÂN HỆ THU MUA & PHIÊN CÂN LÚA)
  // =========================================================================
  getPurchasingSessions() {
    this.ensurePurchasingData();
    return this.data.purchasing_sessions || [];
  },

  getPurchasingSession(sessionId) {
    this.ensurePurchasingData();
    return (this.data.purchasing_sessions || []).find(s => s.id === sessionId) || null;
  },

  addPurchasingSession(sessionObj) {
    this.ensurePurchasingData();
    const sessions = this.data.purchasing_sessions;
    
    // Auto generate STT
    const nextStt = sessions.length > 0 ? Math.max(...sessions.map(s => s.stt || 0)) + 1 : 1;
    const newId = 'session_' + Date.now();

    const newSession = {
      id: newId,
      stt: nextStt,
      ngay_can: sessionObj.ngay_can || new Date().toISOString().replace('T', ' ').slice(0, 16),
      ho_sx: sessionObj.ho_sx || 'Hộ nông dân',
      dia_chi: sessionObj.dia_chi || '',
      dien_thoai: sessionObj.dien_thoai || '',
      xu_dong: sessionObj.xu_dong || 'La Châu',
      can_bo_can: sessionObj.can_bo_can || 'Cán bộ cân',
      xe_nhan: sessionObj.xe_nhan || 'Xe A',
      loai_giong: sessionObj.loai_giong || 'J02',
      chi_tiet_can: Array.isArray(sessionObj.chi_tiet_can) ? sessionObj.chi_tiet_can : [],
      tong_so_bao: parseInt(sessionObj.tong_so_bao) || 0,
      luong_tuoi_kg: parseFloat(sessionObj.luong_tuoi_kg) || 0,
      ty_le_tru_pct: parseFloat(sessionObj.ty_le_tru_pct) != null ? parseFloat(sessionObj.ty_le_tru_pct) : 12.0,
      luong_kho_kg: parseFloat(sessionObj.luong_kho_kg) || 0,
      don_gia_kg: parseFloat(sessionObj.don_gia_kg) || 0,
      thanh_tien: parseFloat(sessionObj.thanh_tien) || 0,
      ghi_chu: sessionObj.ghi_chu || ''
    };

    // Remember unit price
    if (newSession.loai_giong && newSession.don_gia_kg > 0) {
      this.setRememberedPrice(newSession.loai_giong, newSession.don_gia_kg);
    }

    sessions.unshift(newSession); // Add to top
    this.persist();
    return newSession;
  },

  updatePurchasingSession(sessionId, updatedObj) {
    this.ensurePurchasingData();
    const idx = (this.data.purchasing_sessions || []).findIndex(s => s.id === sessionId);
    if (idx === -1) return false;

    const existing = this.data.purchasing_sessions[idx];
    this.data.purchasing_sessions[idx] = {
      ...existing,
      ...updatedObj,
      id: existing.id,
      stt: existing.stt
    };

    // Remember unit price
    if (updatedObj.loai_giong && updatedObj.don_gia_kg > 0) {
      this.setRememberedPrice(updatedObj.loai_giong, updatedObj.don_gia_kg);
    }

    this.persist();
    return this.data.purchasing_sessions[idx];
  },

  deletePurchasingSession(sessionId) {
    this.ensurePurchasingData();
    const initialLen = this.data.purchasing_sessions.length;
    this.data.purchasing_sessions = this.data.purchasing_sessions.filter(s => s.id !== sessionId);
    if (this.data.purchasing_sessions.length !== initialLen) {
      this.persist();
      return true;
    }
    return false;
  },

  getRememberedPrice(variety) {
    this.ensurePurchasingData();
    if (!this.data.remembered_prices) return 8000;
    return this.data.remembered_prices[variety] || 8000;
  },

  setRememberedPrice(variety, price) {
    this.ensurePurchasingData();
    if (!this.data.remembered_prices) this.data.remembered_prices = {};
    this.data.remembered_prices[variety] = parseFloat(price) || 0;
    this.persist();
  },

  // Persist current state to localStorage
  persist() {
    try {
      if (this.data) {
        localStorage.setItem('agrigis_custom_raw_data', JSON.stringify(this.data));
      }
      if (this.geoJson) {
        localStorage.setItem('agrigis_custom_geojson', JSON.stringify(this.geoJson));
      }
    } catch (e) {
      console.warn('LocalStorage save error:', e);
    }
  },

  // Helper formatters
  formatArea(m2) {
    if (m2 == null || isNaN(m2)) return '0 m²';
    return Number(m2).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + ' m²';
  },

  formatAreaHa(m2) {
    if (m2 == null || isNaN(m2)) return '0 ha';
    const ha = m2 / 10000;
    return Number(ha).toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ha';
  },

  formatCurrency(num) {
    if (num == null || isNaN(num)) return '0 đ';
    return Math.round(num).toLocaleString('vi-VN') + ' đ';
  }
};

if (typeof window !== 'undefined') {
  window.AgriData = AgriData;
}
