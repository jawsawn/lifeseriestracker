import fs from "node:fs/promises";

const CHANNELS = [
    { name: "Bigbst4tz2", channelId: "UC_msGd9XFp8kggtOQu6uARg" },
    { name: "GoodTimesWithScar", channelId: "UCodkNmk9oWRTIYZdr_HuSlg" },
    { name: "ImpulseSV", channelId: "UCuMJPFqazQI4SofSFEd-5zA" },
    { name: "PearlescentMoon", channelId: "UC1GJ5aeqpEWklMBQ3oXrPQQ" },
    { name: "ZombieCleo", channelId: "UCjI5qxhtyv3srhWr60HemRw" },
    { name: "GeminiTay", channelId: "UCUBsjvdHcwZd3ztdY1Zadcw" },
    { name: "Grian", channelId: "UCR9Gcq0CMm6YgTzsDxAxjOQ" },
    { name: "InTheLittleWood", channelId: "UCTSu4x8ahsJ16T9fWiwlKdg" },
    { name: "Rendog", channelId: "UCDpdtiUfcdUCzokpRWORRqA" },
    { name: "Skizzleman", channelId: "UCYdXHOv7srjm-ZsNsTcwbBw" },
    { name: "Smajor1995", channelId: "UCxucf8O8itcmkqu3d7yUavg" },
    { name: "SmallishBeans", channelId: "UC4qdHN4zHhd4VvNy3zNgXPA" },
    { name: "BdoubleO100", channelId: "UClu2e7S8atp6tG2galK9hgg" },
    { name: "Solidarity", channelId: "UC6XAct-Bus4x3mYz3VC_HUw" },
    { name: "MumboJumbo", channelId: "UChFur_NwVSbUozOcF_F2kMg" }
];

function decodeXmlEntities(str) {
    return str
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#39;|&apos;/g, "'")
        .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
        .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)));
}

function parseLatestEntry(xml) {
    const entryMatch = xml.match(/<entry>([\s\S]*?)<\/entry>/);
    if (!entryMatch) throw new Error("No <entry> found in feed");
    const entry = entryMatch[1];

    const idMatch = entry.match(/<yt:videoId>([^<]+)<\/yt:videoId>/);
    if (!idMatch) throw new Error("No <yt:videoId> found in entry");

    const titleMatch = entry.match(/<title>([\s\S]*?)<\/title>/);
    const publishedMatch = entry.match(/<published>([^<]+)<\/published>/);

    return {
        videoId: idMatch[1].trim(),
        title: titleMatch ? decodeXmlEntities(titleMatch[1].trim()) : "",
        publishedDate: publishedMatch ? publishedMatch[1].trim() : null
    };
}

async function fetchChannelFeed(channel, retries = 2) {
    const url = `https://www.youtube.com/feeds/videos.xml?channel_id=${channel.channelId}`;
    let lastErr;
    for (let attempt = 0; attempt <= retries; attempt++) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 10000);
        try {
            const res = await fetch(url, {
                signal: controller.signal,
                headers: {
                    "User-Agent": "Mozilla/5.0 (compatible; LifeSeriesTracker/1.0)",
                    "Cache-Control": "no-cache"
                }
            });
            clearTimeout(timer);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const xml = await res.text();
            return parseLatestEntry(xml);
        } catch (err) {
            clearTimeout(timer);
            lastErr = err;
            if (attempt < retries) {
                await new Promise(r => setTimeout(r, 500 * (attempt + 1)));
            }
        }
    }
    throw lastErr;
}

function getArg(flag, fallback) {
    const idx = process.argv.indexOf(flag);
    return idx !== -1 && process.argv[idx + 1] ? process.argv[idx + 1] : fallback;
}

async function main() {
    const outPath = getArg("--out", "videos.json");
    const prevPath = getArg("--prev", "");

    let prevVideos = {};
    if (prevPath) {
        try {
            const raw = await fs.readFile(prevPath, "utf8");
            const parsed = JSON.parse(raw);
            if (parsed && parsed.videos && typeof parsed.videos === "object") {
                prevVideos = parsed.videos;
            }
        } catch {
            // No previous file available
        }
    }

    const videos = {};
    let okCount = 0;

    await Promise.all(CHANNELS.map(async (ch) => {
        try {
            const latest = await fetchChannelFeed(ch);
            videos[ch.channelId] = latest;
            okCount++;
        } catch (err) {
            console.warn(`Failed to fetch ${ch.name} (${ch.channelId}): ${err.message}`);
            if (prevVideos[ch.channelId]) {
                videos[ch.channelId] = prevVideos[ch.channelId];
            }
        }
    }));

    if (okCount === 0) {
        throw new Error("Failed to fetch all YouTube channel feeds");
    }

    const payload = {
        updatedAt: new Date().toISOString(),
        videos
    };

    await fs.writeFile(outPath, JSON.stringify(payload, null, 2) + "\n", "utf8");
    console.log(`Updated ${okCount}/${CHANNELS.length} channels -> ${outPath}`);
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
