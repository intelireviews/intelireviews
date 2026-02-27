const express = require('express');
const router = express.Router();

const BETTERSTACK_API = 'https://uptime.betterstack.com/api/v2';

async function fetchBetterStack(endpoint) {
  const token = process.env.BETTERSTACK_API_TOKEN;
  if (!token) return null;

  const res = await fetch(`${BETTERSTACK_API}${endpoint}`, {
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
  });

  if (!res.ok) {
    console.warn(`[Monitoring] Better Stack API ${endpoint} returned ${res.status}`);
    return null;
  }

  return res.json();
}

router.get('/status', async (req, res) => {
  try {
    const payload = {
      statusPageUrl: process.env.BETTERSTACK_STATUS_PAGE_URL || null,
      uptime: null,
      avgResponseTime: null,
      monitors: [],
    };

    const monitorsData = await fetchBetterStack('/monitors');
    if (monitorsData?.data) {
      let totalUptime = 0;
      let totalResponse = 0;
      let countWithUptime = 0;
      let countWithResponse = 0;

      payload.monitors = monitorsData.data.map((m) => {
        const attrs = m.attributes || {};
        const uptime = attrs.uptime != null ? parseFloat(attrs.uptime) : null;
        const rt =
          attrs.response_times != null
            ? Math.round(
                attrs.response_times.reduce((a, b) => a + b, 0) /
                  attrs.response_times.length
              )
            : null;

        if (uptime != null) {
          totalUptime += uptime;
          countWithUptime++;
        }
        if (rt != null) {
          totalResponse += rt;
          countWithResponse++;
        }

        return {
          id: m.id,
          name: attrs.pronounceable_name || attrs.url,
          url: attrs.url,
          status: attrs.status || 'unknown',
          uptime: uptime != null ? Math.round(uptime * 100) / 100 : null,
          responseTime: rt,
          checkFrequency: attrs.check_frequency,
          lastCheckedAt: attrs.last_checked_at,
        };
      });

      if (countWithUptime > 0) {
        payload.uptime = Math.round((totalUptime / countWithUptime) * 100) / 100;
      }
      if (countWithResponse > 0) {
        payload.avgResponseTime = Math.round(totalResponse / countWithResponse);
      }
    }

    res.json(payload);
  } catch (err) {
    console.error('[Monitoring] /status error:', err.message);
    res.status(500).json({ error: 'Failed to fetch monitoring data' });
  }
});

module.exports = router;
