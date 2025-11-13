// next-app/server.js

const { createServer } = require('http');
const { parse } = require('url');
const next = require('next');
const { Server } = require('socket.io');
const mqtt = require('mqtt');
const { InfluxDB, Point } = require('@influxdata/influxdb-client');

console.log('--- Server script started (Multi-Device, Native HTTP, Final Version) ---');

const dev = process.env.NODE_ENV !== 'production';
const app = next({ dev });
const handle = app.getRequestHandler();

// --- CONFIGURATION ---
const port = process.env.PORT || 3000;
const influxUrl = process.env.INFLUX_URL || 'http://influxdb:8086';
const influxToken = process.env.DOCKER_INFLUXDB_INIT_ADMIN_TOKEN;
const influxOrg = process.env.DOCKER_INFLUXDB_INIT_ORG;
const influxBucket = process.env.DOCKER_INFLUXDB_INIT_BUCKET;
const mqttBroker = process.env.MQTT_BROKER_URL || 'mqtt://mosquitto:1883';

// --- INITIALIZATION ---
const influxDB = new InfluxDB({ url: influxUrl, token: influxToken });
const writeApi = influxDB.getWriteApi(influxOrg, influxBucket);
const queryApi = influxDB.getQueryApi(influxOrg);

const mqttOptions = {
    clientId: `nextjs-server-${Math.random().toString(16).slice(2)}`,
    protocolVersion: 4,
    connectTimeout: 10000,
};

app.prepare().then(() => {
    // --- In-memory cache for the last known state of each device ---
    const deviceStateCache = {};

    // --- Create Native HTTP Server ---
    const server = createServer(async (req, res) => {
        const parsedUrl = parse(req.url, true);
        const { pathname } = parsedUrl;

        // --- Custom API Route Handling ---
        if (pathname === '/api/history') {
            const { range = '1h', deviceId } = parsedUrl.query;
            let fluxQuery = `
                from(bucket: "${influxBucket}")
                |> range(start: -${range})
                |> filter(fn: (r) => r._measurement == "device_metrics")
            `;
            if (deviceId) {
                fluxQuery += `|> filter(fn: (r) => r.deviceId == "${deviceId}")\n`;
            }
            fluxQuery += `|> pivot(rowKey:["_time"], columnKey: ["_field"], valueColumn: "_value") |> sort(columns: ["_time"])`;
            
            try {
                const results = await queryApi.collectRows(fluxQuery);
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify(results));
            } catch (e) {
                console.error('!!! Error querying InfluxDB:', e);
                res.statusCode = 500;
                res.end(JSON.stringify({ error: 'Failed to query database' }));
            }
        } else if (pathname === '/api/command' && req.method === 'POST') {
            let body = '';
            req.on('data', chunk => { body += chunk.toString(); });
            req.on('end', () => {
                try {
                    const { deviceId, command, value } = JSON.parse(body);
                    if (!deviceId || command === undefined) {
                        res.statusCode = 400;
                        res.end(JSON.stringify({ error: 'deviceId and command are required.' }));
                        return;
                    }
                    const commandTopic = `iot/device/${deviceId}/command`;
                    const payload = JSON.stringify({ command, value });
                    mqttClient.publish(commandTopic, payload, (err) => {
                        if (err) {
                            console.error(`!!! Failed to publish command to ${commandTopic}:`, err);
                            res.statusCode = 500;
                            res.end(JSON.stringify({ error: 'Failed to send command' }));
                            return;
                        }
                        console.log(`>>> Sent command to ${commandTopic}:`, payload);
                        res.statusCode = 200;
                        res.end(JSON.stringify({ success: true, message: 'Command sent.' }));
                    });
                } catch (e) {
                    res.statusCode = 400;
                    res.end(JSON.stringify({ error: 'Invalid JSON body.' }));
                }
            });
        } else {
            // --- Hand off all other requests to Next.js ---
            handle(req, res, parsedUrl);
        }
    });

    // Attach Socket.IO to the native server
    const io = new Server(server, { cors: { origin: '*' } });
    
    // Initiate MQTT Connection and Attach Listeners
    console.log(`--- Attaching MQTT listeners and connecting to ${mqttBroker} ---`);
    const mqttClient = mqtt.connect(mqttBroker, mqttOptions);

    mqttClient.on('connect', () => {
        console.log('>>> MQTT Client connected successfully! <<<');
        const telemetryTopic = 'iot/device/+/telemetry';
        const stateTopic = 'iot/device/+/state';
        
        mqttClient.subscribe(telemetryTopic, (err) => {
            if(err) console.error("Telemetry subscription error:", err);
            else console.log("Subscribed to telemetry topic:", telemetryTopic);
        });
        mqttClient.subscribe(stateTopic, (err) => {
            if(err) console.error("State subscription error:", err);
            else console.log("Subscribed to state topic:", stateTopic);
        });
    });

    mqttClient.on('message', (topic, message) => {
        const topicParts = topic.split('/');
        const messageType = topicParts[3]; // 'telemetry' or 'state'
        
        try {
            const data = JSON.parse(message.toString());

            if (messageType === 'telemetry') {
                io.emit('new-telemetry', data);
                
                const point = new Point('device_metrics').tag('deviceId', data.deviceId);
                let hasField = false;
                if (data.temperature != null) { point.floatField('temperature', data.temperature); hasField = true; }
                if (data.humidity != null) { point.floatField('humidity', data.humidity); hasField = true; }
                if (hasField) {
                    point.timestamp(new Date(data.timestamp * 1000));
                    writeApi.writePoint(point);
                    writeApi.flush().catch(e => { console.error('!!! Error flushing writes to InfluxDB:', e); });
                }
            } else if (messageType === 'state') {
                // Update the server's cache with the new state
                deviceStateCache[data.deviceId] = data;
                // Broadcast the state update to all connected web clients
                io.emit('device-state-update', data);
            }
        } catch (e) { console.error('!!! Error processing MQTT message:', e); }
    });

    // Handle new web client connections
    io.on('connection', (socket) => {
        console.log('>>> New web client connected. Sending initial states cache.');
        // Immediately send the entire cache of known states to the new client
        socket.emit('initial-states', Object.values(deviceStateCache));

        // Listen for a specific request from an individual device page
        socket.on('request-device-state', (deviceId) => {
            console.log(`>>> Received request for state of ${deviceId}`);
            // Ask the emulator to report its state
            const commandTopic = `iot/device/${deviceId}/command`;
            mqttClient.publish(commandTopic, JSON.stringify({ command: 'get_state' }));
        });
    });

    server.listen(port, (err) => {
        if (err) throw err;
        console.log(`--- SERVER IS READY AND LISTENING ON http://localhost:${port} ---`);
    });
});