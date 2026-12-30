#!/usr/bin/env node

const axios = require('axios');
const fs = require('fs');
const path = require('path');
const archiver = require('archiver');
const { google } = require('googleapis');
const https = require('https');

// Google Sheets API setup
const SCOPES = ['https://www.googleapis.com/auth/spreadsheets'];
const SHEET_ID = '1JpTAoeTHQOEhAOBM58sKuxq0sCdKSaTOlQK0fTsjWe0';  // Replace with your Google Sheet ID
const TOKEN_PATH = 'token.json';
const CREDENTIALS_PATH = 'credentials.json';
const COC_API_TOKEN = 'eyJ0eXAiOiJKV1QiLCJhbGciOiJIUzUxMiIsImtpZCI6IjI4YTMxOGY3LTAwMDAtYTFlYi03ZmExLTJjNzQzM2M2Y2NhNSJ9.eyJpc3MiOiJzdXBlcmNlbGwiLCJhdWQiOiJzdXBlcmNlbGw6Z2FtZWFwaSIsImp0aSI6IjhjNzVlMjgyLTY1ZWYtNGJjOS04MWI1LTgyOWFmNDViYzQzMCIsImlhdCI6MTczMDM4OTM0MSwic3ViIjoiZGV2ZWxvcGVyL2QzZGRjNWQ3LTA3YTEtMjM2YS0wMTA3LWYzZWE4NWIxOWRkMyIsInNjb3BlcyI6WyJjbGFzaCJdLCJsaW1pdHMiOlt7InRpZXIiOiJkZXZlbG9wZXIvc2lsdmVyIiwidHlwZSI6InRocm90dGxpbmcifSx7ImNpZHJzIjpbIjEzLjYwLjI1NS4yMjUiXSwidHlwZSI6ImNsaWVudCJ9XX0.Y6VojlMx5v71dODH-CjPC1mnPkk1NM8HvzoXIMKpd7tiQygfDcLBZLLJtWuFTHgsltpc9qjz4Ch1c6YNMgGFNg';  // Clash of Clans API token
const proxyUrl = 'http://13.60.255.225:3000/clash-proxy'; // Proxy server URL
const clanTags = ['#28CV08YP', '#PGVPLRQL', '#2QQV0CCPJ', '#2LLPPVPUC', '#2GYUYRQPG', '#2Q822P8UY', '#2QPLJ8JVY', '#2Q98PCGVL', '#2L99PVR8C', '#2Q9C90V8U', '#2YVP0YPG8', '#2PLPJUYPQ', '#8L0UGYYL', '#2JC9J2PL2', '#8J8YCGUJ', '#8Y9Y0002', '#2LVC0UYVU', "#2J2Y8Q98V", '#2JPR2UPR2', '#GGRY80R0', '#2LQYLVQ82', '#2LJVPQJRQ', '#2YRPL0PQ0', '#8CUCUQ2L', '#Y880CVR0', '#22CJ9CRL0', '#LP8RJGGC', '#2RPGYVQV8'];  // All Clan Tags
//                 东京有点热 | NUMBER ONE |  THE END    | P.VENGEANCE |  P. TITANS  |  P. POWER   |  P. MINI    |  P.INSTINCT |  P. FOCUS   |  P. FICTION |  P. FEEDER  |  NIGHTHAWKS |  OTTOMAN   |  P.VALKYRIE | DANGERKING |  DRAGONFLY |  3STAR MONS |  P. BLOOM   |  PANTHEON   |  K. HYDRA  |  PINEAPPLE  |  MISFIT     |  K. VOODOO  |  K.SINNERS |  K. CHAOS  |  K. ACADIA  |  K. FATALE |  RA'S HIDE

// Agent for TLS/SSL compatibility
const agent = new https.Agent({ rejectUnauthorized: false });

// Utility function to log messages
const now = new Date();
const timestamp = `${String(now.getHours()).padStart(2, '0')}-${String(now.getMinutes()).padStart(2, '0')}-${String(now.getSeconds()).padStart(2, '0')} ${String(now.getDate()).padStart(2, '0')}-${String(now.getMonth() + 1).padStart(2, '0')}-${now.getFullYear()}`;
const logDir = path.join(__dirname, 'logs');
if (!fs.existsSync(logDir)) fs.mkdirSync(logDir, { recursive: true });
const logFilePath = path.join(logDir, `log-${timestamp}.log`);
const logStream = fs.createWriteStream(logFilePath, { flags: 'a' });
const log = (message) => {
    console.log(message);
    logStream.write(`${new Date().toISOString()} - ${message}\n`);
};

// Google Sheets Authorization
async function authorize() {
    const credentials = JSON.parse(fs.readFileSync(CREDENTIALS_PATH, 'utf8'));
    const { client_secret, client_id, redirect_uris } = credentials.installed;
    const oAuth2Client = new google.auth.OAuth2(client_id, client_secret, redirect_uris[0]);
    if (fs.existsSync(TOKEN_PATH)) oAuth2Client.setCredentials(JSON.parse(fs.readFileSync(TOKEN_PATH, 'utf8')));
    return google.sheets({ version: 'v4', auth: oAuth2Client });
}

// Function to archive the existing clan data
async function archiveClanData() {
    const archiveDir = path.join(__dirname, 'archives');
    if (!fs.existsSync(archiveDir)) fs.mkdirSync(archiveDir);
    const archiveName = `archive-${timestamp}.zip`;
    const archivePath = path.join(archiveDir, archiveName);
    const output = fs.createWriteStream(archivePath);
    const archive = archiver('zip', { zlib: { level: 9 } });

    output.on('close', () => log(`Archive created at ${archivePath} (${archive.pointer()} bytes)`));
    archive.on('error', err => { throw err; });

    archive.pipe(output);
    archive.directory(path.join(__dirname, 'clan_data'), false);
    await archive.finalize();
}

// Proxy Request Functions
async function getCwlGroup(clanTag) {
    try {
        log(`Fetching CWL group for clan ${clanTag}`);
        const response = await axios.post(proxyUrl, { endpoint: `clans/${encodeURIComponent(clanTag)}/currentwar/leaguegroup` }, { httpsAgent: agent });
        return response.data;
    } catch (error) {
        console.error(`Error fetching CWL group for clan ${clanTag}: ${error.message}`);
        return null;
    }
}

async function getWarDetails(warTag) {
    if (!warTag) {
        log('War tag is undefined; skipping request to getWarDetails.');
        return null;
    }
    try {
        const endpoint = `clanwarleagues/wars/${encodeURIComponent(warTag)}`;
        const response = await axios.post(proxyUrl, { endpoint: endpoint }, { httpsAgent: agent });
        return response.data;
    } catch (error) {
        console.error(`Error fetching war details for warTag ${warTag}: ${error.message}`);
        return null;
    }
}

async function processCwlGroupData(clanTag) {
    const cwlGroup = await getCwlGroup(clanTag);
    if (!cwlGroup || !cwlGroup.rounds) {
        log(`No CWL group or rounds data found for clan ${clanTag}`);
        return [];
    }

    const clanData = [];
    for (const [roundIndex, round] of cwlGroup.rounds.entries()) {
        for (const warTag of round.warTags) {
            if (warTag === '#0') continue; // Skip invalid war tags

            const warDetails = await getWarDetails(warTag);
            if (!warDetails) continue;

            // Check if the selected clan is the host or opponent in the war
            const isHostClan = warDetails.clan.tag === clanTag;
            const selectedClanData = isHostClan ? warDetails.clan : warDetails.opponent;
            const opponentClanData = isHostClan ? warDetails.opponent : warDetails.clan;

            // Confirm the selected clan's perspective
            if (selectedClanData.tag !== clanTag) continue;

            selectedClanData.members.forEach(member => {
                const attacks = member.attacks || [];

                // Record each actual attack made by the selected clan
                attacks.forEach(attack => {
                    // Find the opponent's town hall level if available
                    const opponentTownhallLevel = opponentClanData.members.find(m => m.tag === attack.defenderTag)?.townhallLevel || null;

                    clanData.push({
                        clanTag,
                        clanName: selectedClanData.name,
                        playerTag: member.tag,
                        playerName: member.name,
                        day: roundIndex + 1,
                        destructionPercentage: attack.destructionPercentage,
                        missedAttack: false,
                        stars: attack.stars,
                        townhallLevel: member.townhallLevel,
                        opponentTownhallLevel
                    });
                });

                // Record missed attacks only if the war has ended
                if (attacks.length === 0 && warDetails.state === 'warEnded') {
                    clanData.push({
                        clanTag,
                        clanName: selectedClanData.name,
                        playerTag: member.tag,
                        playerName: member.name,
                        day: roundIndex + 1,
                        destructionPercentage: 0,
                        missedAttack: true,
                        stars: 0,
                        townhallLevel: member.townhallLevel,
                        opponentTownhallLevel: null
                    });
                }
            });
        }
    }
    return clanData;
}


function saveUniqueAttacks(clanTag, data) {
    const folderPath = path.join(__dirname, 'clan_data');
    if (!fs.existsSync(folderPath)) fs.mkdirSync(folderPath, { recursive: true });
    const filePath = path.join(folderPath, `${clanTag.replace('#', '')}.json`);

    let existingData = [];
    if (fs.existsSync(filePath)) existingData = JSON.parse(fs.readFileSync(filePath, 'utf8'));

    const newAttacks = data.filter(newAttack => !existingData.some(existingAttack =>
        existingAttack.playerTag === newAttack.playerTag &&
        existingAttack.day === newAttack.day &&
        existingAttack.stars === newAttack.stars &&
        existingAttack.destructionPercentage === newAttack.destructionPercentage
    ));

    if (newAttacks.length > 0) {
        const updatedData = [...existingData, ...newAttacks];
        fs.writeFileSync(filePath, JSON.stringify(updatedData, null, 2));
        log(`Saved ${newAttacks.length} new attacks for clan ${clanTag}`);
    } else {
        log(`No new attacks to save for clan ${clanTag}`);
    }
}

// Helper to load and aggregate data from files
function loadClanData(clanTags) {
    const combinedData = [];
    clanTags.forEach(clanTag => {
        const filePath = path.join(__dirname, 'clan_data', `${clanTag.replace('#', '')}.json`);
        if (fs.existsSync(filePath)) {
            const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
            combinedData.push(...data);
        } else {
            log(`No data file found for clan ${clanTag}`);
        }
    });
    return combinedData;
}

// Aggregate data for Clan and Player Summary
function calculateClanSummary(clanData) {
    const clanSummary = {};
    clanData.forEach(data => {
        if (!clanSummary[data.clanTag]) {
            clanSummary[data.clanTag] = { 
                clanTag: data.clanTag, 
                clanName: data.clanName,  // Add clan name
                totalPlayers: new Set(), 
                totalWars: 0, 
                totalStars: 0, 
                totalDestruction: 0, 
                totalMissedAttacks: 0 
            };
        }
        const clan = clanSummary[data.clanTag];
        clan.totalPlayers.add(data.playerTag);
        clan.totalWars += 1;
        clan.totalStars += data.stars;
        clan.totalDestruction += data.destructionPercentage;
        if (data.missedAttack) clan.totalMissedAttacks += 1;
    });

    return Object.values(clanSummary).map(clan => ({
        clanTag: clan.clanTag,
        clanName: clan.clanName,  // Add clan name to summary output
        totalPlayers: clan.totalPlayers.size,
        totalWars: clan.totalWars,
        avgStars: (clan.totalStars / clan.totalWars).toFixed(2),
        avgDestruction: (clan.totalDestruction / clan.totalWars).toFixed(2),
        totalMissedAttacks: clan.totalMissedAttacks
    }));
}


function calculatePlayerSummary(clanData) {
    const playerSummary = {};
    clanData.forEach(data => {
        if (!playerSummary[data.playerTag]) {
            playerSummary[data.playerTag] = { 
                clanTag: data.clanTag, 
                clanName: data.clanName,  // Add clan name
                playerName: data.playerName, 
                playerTag: data.playerTag, 
                totalDaysMissed: 0, 
                attacks: 0, 
                totalStars: 0, 
                totalDestruction: 0 
            };
        }
        const player = playerSummary[data.playerTag];
        player.attacks += 1;
        player.totalStars += data.stars;
        player.totalDestruction += data.destructionPercentage;
        if (data.missedAttack) player.totalDaysMissed += 1;
    });

    return Object.values(playerSummary).map(player => ({
        clanTag: player.clanTag,
        clanName: player.clanName,  // Add clan name to summary output
        playerName: player.playerName,
        playerTag: player.playerTag,
        totalDaysMissed: player.totalDaysMissed,
        attacks: player.attacks,
        totalStars: player.totalStars,
        avgDestruction: (player.totalDestruction / player.attacks).toFixed(2)
    }));
}


// Google Sheets Update
async function updateGoogleSheet(sheets, attacksData, clanSummary, playerSummary) {
    const rows = attacksData.map(data => [
        data.clanTag, data.clanName, data.playerTag, data.playerName, data.day, data.destructionPercentage,
        data.missedAttack ? 'yes' : 'no', data.stars, data.townhallLevel, data.opponentTownhallLevel
    ]);

    const summaryRows = clanSummary.map(stat => [
        stat.clanTag, stat.clanName, stat.totalPlayers, stat.totalWars, stat.avgStars, stat.avgDestruction, stat.totalMissedAttacks
    ]);

    const playerRows = playerSummary.map(player => [
        player.clanTag, player.clanName, player.playerName, player.playerTag, player.totalDaysMissed, player.attacks, player.totalStars, player.avgDestruction
    ]);

    // Clear contents of the target sheets while preserving the formatting
    await sheets.spreadsheets.values.clear({
        spreadsheetId: SHEET_ID,
        range: 'Attack!A1:Z5000',
    });
    await sheets.spreadsheets.values.clear({
        spreadsheetId: SHEET_ID,
        range: 'Clans!A1:Z5000',
    });
    await sheets.spreadsheets.values.clear({
        spreadsheetId: SHEET_ID,
        range: 'Players!A1:Z5000',
    });

    await sheets.spreadsheets.values.update({
        spreadsheetId: SHEET_ID,
        range: 'Attack!A4',
        valueInputOption: 'RAW',
        resource: { values: [['Clan Tag', 'Clan Name', 'Player Tag', 'Player Name', 'Day', '%', 'Miss', 'Stars', 'TH', 'ETH'], ...rows] }
    });

    await sheets.spreadsheets.values.update({
        spreadsheetId: SHEET_ID,
        range: 'Clans!A1',
        valueInputOption: 'RAW',
        resource: { values: [['Clan Tag', 'Clan Name', 'Total Players', 'Total Wars', 'Avg Stars', 'Avg %', 'Total Misses'], ...summaryRows] }
    });

    await sheets.spreadsheets.values.update({
        spreadsheetId: SHEET_ID,
        range: 'Players!A1',
        valueInputOption: 'RAW',
        resource: { values: [['Clan Tag', 'Clan Name', 'Player Name', 'Player Tag', 'Total Misses', 'Attacks', 'Total Stars', 'Avg %'], ...playerRows] }
    });

    // Update timestamp and CWL season
    await sheets.spreadsheets.values.update({
        spreadsheetId: SHEET_ID,
        range: 'Attack!A2',
        valueInputOption: 'RAW',
        resource: { values: [[`Last updated at ${timestamp}`]] }
    });

    const cwlSeason = `${now.getFullYear()}-${now.getMonth() + 1}`;

    await sheets.spreadsheets.values.update({
        spreadsheetId: SHEET_ID,
        range: 'Attack!A1',
        valueInputOption: 'RAW',
        resource: { values: [[`CWL Season: ${cwlSeason}`]] }
    });
}

// Main Execution
(async () => {
    const sheets = await authorize();

    // Archive the current data before processing new data
    await archiveClanData();

    for (const clanTag of clanTags) {
        log(`Processing CWL data for clan ${clanTag}`);
        const clanData = await processCwlGroupData(clanTag);
        saveUniqueAttacks(clanTag, clanData);
    }

    // Load all clan data after files have been saved
    const combinedData = loadClanData(clanTags);

    const clanSummary = calculateClanSummary(combinedData);
    const playerSummary = calculatePlayerSummary(combinedData);

    await updateGoogleSheet(sheets, combinedData, clanSummary, playerSummary);
    log('All data processing and Google Sheets update complete.');
})();