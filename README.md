# SOTI-like MDM Console for Android Devices

A production-ready Mobile Device Management (MDM) console inspired by SOTI, built with React and deployed on Vercel. Features comprehensive Android device management including automated enrollment, policy management, monitoring, remote operations, and enterprise-grade security.

## 🚀 Features

### Core MDM Functionality
- **Automated Enrollment**: Secure device enrollment via Wi-Fi credentials and enrollment tokens
- **Policy Management**: Granular control over device features (camera, Bluetooth, app installation, VPN)
- **Device Monitoring**: Real-time status tracking, last seen timestamps, and device health
- **Remote Operations**: Device wipe, force sync, and policy updates
- **App Management**: Corporate app catalog with install/uninstall capabilities
- **Profile Management**: Device profiles for different security levels and configurations

### Enterprise Security
- **JWT Authentication**: Secure token-based authentication with bcrypt password hashing
- **SQLite Database**: Persistent data storage with proper schema and relationships
- **Audit Logging**: Complete audit trail of all administrative actions
- **Role-Based Access**: Extensible user roles and permissions system

### Advanced Features
- **Google Android Management API Integration**: Ready for production device enrollment
- **Per-Device App Views**: Individual device app management and monitoring
- **Force Sync**: Manual device synchronization capabilities
- **Agent Configuration**: Guidelines for Device Policy Controller (DPC) implementation

## 🏗️ Architecture

### Frontend (React + TypeScript + Vite)
- Modern React 18 with TypeScript for type safety
- Responsive UI with dark theme
- Real-time API integration
- Component-based architecture

### Backend (Express.js + SQLite)
- RESTful API with JWT middleware
- SQLite database with proper schema
- Async/await patterns throughout
- CORS enabled for cross-origin requests

### Database Schema
- **Users**: Admin authentication and roles
- **Devices**: Device inventory with policies and apps
- **Profiles**: Reusable device configuration templates
- **App Repository**: Corporate app catalog
- **Audit Logs**: Complete action history
- **Settings**: System configuration

## 🚀 Quick Start

### Prerequisites
- Node.js 18+
- npm or yarn

### Installation
```bash
# Clone repository
git clone <repository-url>
cd soti-mdm-console

# Install dependencies
npm install

# Start development servers
npm run dev:full
```

This starts:
- Frontend: http://localhost:5173
- Backend API: http://localhost:4000

### Default Credentials
- Username: `admin`
- Password: `password`

## 📡 API Endpoints

### Authentication
- `POST /api/login` - User authentication (returns JWT token)

### Device Management
- `GET /api/devices` - List all devices
- `POST /api/enroll` - Enroll new device
- `POST /api/devices/:id/policy` - Update device policy
- `POST /api/devices/:id/wipe` - Remote wipe device
- `POST /api/devices/:id/sync` - Force device sync
- `GET /api/devices/:id/apps` - Get device installed apps

### Profile Management
- `GET /api/profiles` - List device profiles
- `POST /api/profiles` - Create new profile
- `PUT /api/profiles/:id` - Update profile
- `DELETE /api/profiles/:id` - Delete profile
- `POST /api/devices/:id/apply-profile` - Apply profile to device

### App Management
- `GET /api/apps` - Get app catalog
- `POST /api/devices/:id/apps/install` - Install app on device
- `POST /api/devices/:id/apps/:packageName/uninstall` - Uninstall app

### Audit & Configuration
- `GET /api/audit` - View audit logs
- `GET /api/agent-config` - Get agent configuration

### Android Management API
- `POST /api/android/enroll` - Create enrollment token (requires Google API setup)

## 🔧 Production Deployment

### Backend Setup
1. Set environment variables:
   ```bash
   JWT_SECRET=your-secure-jwt-secret
   GOOGLE_SERVICE_ACCOUNT_KEY_FILE=path/to/service-account.json
   ANDROID_ENTERPRISE_ID=your-enterprise-id
   ```

2. For Google Android Management API:
   - Create Google Cloud Project
   - Enable Android Management API
   - Create Service Account with appropriate permissions
   - Download service account key file

### Vercel Deployment
```bash
# Install Vercel CLI
npm i -g vercel

# Login and deploy
vercel login
vercel --prod
```

### Environment Variables for Vercel
- `JWT_SECRET`: Secure JWT signing key
- `GOOGLE_SERVICE_ACCOUNT_KEY_FILE`: Path to service account JSON
- `ANDROID_ENTERPRISE_ID`: Google Enterprise ID

## 📱 Android Integration

### Device Policy Controller (DPC)
The system includes configuration for Android Device Policy Controller apps:
- DPC Package: `com.example.mdm.dpc`
- API Endpoint: Configurable for device communication
- Enrollment Instructions: Android Management API integration

### Real Device Enrollment
1. Generate enrollment tokens via Google API
2. Distribute tokens via QR codes or URLs
3. Devices automatically enroll and apply policies
4. Monitor and manage through the console

## 🔒 Security Features

- **Password Hashing**: bcrypt with salt rounds
- **JWT Tokens**: Secure authentication with expiration
- **Input Validation**: Comprehensive request validation
- **Audit Logging**: All actions tracked with timestamps
- **CORS Protection**: Configured for secure API access

## 🧪 Testing

### API Testing
```bash
# Login and get token
TOKEN=$(curl -s http://localhost:4000/api/login -X POST \
  -H "Content-Type: application/json" \
  -d '{"username":"admin","password":"password"}' | jq -r .token)

# Get devices
curl -H "Authorization: Bearer $TOKEN" http://localhost:4000/api/devices
```

### Enrollment Testing
```bash
curl -X POST http://localhost:4000/api/enroll \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "ssid": "CorporateWiFi",
    "password": "securepassword",
    "authToken": "SECURE-MDM-2026",
    "deviceName": "TestDevice",
    "model": "Pixel5"
  }'
```

## 📝 Development Notes

- Database automatically initializes with default data
- SQLite file: `server/mdm.db`
- Default enrollment token: `SECURE-MDM-2026`
- JWT expires in 24 hours
- All API responses include proper error handling

## 🚧 Future Enhancements

- Multi-tenant support
- Advanced reporting and analytics
- Bulk device operations
- Custom policy templates
- Integration with EMM providers
- Mobile app for admin access

## 📄 License

This project is for educational and demonstration purposes. For production use, ensure compliance with Android Management API terms and enterprise security requirements.

