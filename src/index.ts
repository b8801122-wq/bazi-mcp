import { Solar, Lunar, EightChar, LunarUtil } from "lunar-typescript";

export interface Env {}

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "*",
  "Access-Control-Expose-Headers": "Mcp-Session-Id",
};

const TOOLS = [
  {
    name: "getBaziDetail",
    description:
      "根据给定的公历或农历时间计算八字信息。solarDatetime和lunarDatetime必须传且只传其中一个。",
    inputSchema: {
      type: "object",
      properties: {
        solarDatetime: {
          type: "string",
          description: "ISO 格式的阳历时间。例如：`2000-05-15T12:00:00+08:00`。",
        },
        lunarDatetime: {
          type: "string",
          description: "农历时间。例如：`2000-5-15 12:00:00`。",
        },
        gender: {
          type: "number",
          description: "性别。可选。0 - 女，1 - 男。默认 1。",
          default: 1,
        },
        eightCharProviderSect: {
          type: "number",
          description:
            "早晚子时配置。可选。1 - 表示 23:00-23:59 日干支为明天，2 - 表示 23:00-23:59 日干支为当天。默认 2。",
          default: 2,
        },
      },
    },
  },
  {
    name: "getSolarTimes",
    description: "根据给定的八字返回可能的公历时间列表（YYYY-MM-DD HH:mm:ss）。",
    inputSchema: {
      type: "object",
      properties: {
        bazi: {
          type: "string",
          description: "八字，按年柱、月柱、日柱、时柱顺序，用空格隔开。例如：戊寅 己未 己卯 辛未",
        },
      },
      required: ["bazi"],
    },
  },
  {
    name: "getChineseCalendar",
    description: "获取指定公历时间（默认今天）的黄历信息。",
    inputSchema: {
      type: "object",
      properties: {
        solarDatetime: {
          type: "string",
          description: "ISO 格式的阳历时间。例如：`2000-05-15T12:00:00+08:00`。留空默认今天。",
        },
      },
    },
  },
];

const GAN_WUXING: Record<string, string> = {
  甲: "木", 乙: "木", 丙: "火", 丁: "火", 戊: "土",
  己: "土", 庚: "金", 辛: "金", 壬: "水", 癸: "水",
};

const GAN_YINYANG: Record<string, string> = {
  甲: "阳", 乙: "阴", 丙: "阳", 丁: "阴", 戊: "阳",
  己: "阴", 庚: "阳", 辛: "阴", 壬: "阳", 癸: "阴",
};

const ZHI_WUXING: Record<string, string> = {
  子: "水", 丑: "土", 寅: "木", 卯: "木", 辰: "土", 巳: "火",
  午: "火", 未: "土", 申: "金", 酉: "金", 戌: "土", 亥: "水",
};

const ZHI_YINYANG: Record<string, string> = {
  子: "阳", 丑: "阴", 寅: "阳", 卯: "阴", 辰: "阳", 巳: "阴",
  午: "阳", 未: "阴", 申: "阳", 酉: "阴", 戌: "阳", 亥: "阴",
};

function parseSolarFromIso(isoStr?: string): Solar {
  if (!isoStr || isoStr.trim() === "") {
    // 預設以 UTC+8 台灣/中原標準時間為準
    const nowUtc = new Date();
    const cst = new Date(nowUtc.getTime() + 8 * 3600 * 1000);
    return Solar.fromYmdHms(
      cst.getUTCFullYear(),
      cst.getUTCMonth() + 1,
      cst.getUTCDate(),
      cst.getUTCHours(),
      cst.getUTCMinutes(),
      cst.getUTCSeconds()
    );
  }

  // 直接解析字串中的 YYYY-MM-DD 與 HH:mm:ss，避免時區偏移導致跑日
  const m = isoStr
    .trim()
    .match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
  if (m) {
    return Solar.fromYmdHms(
      Number(m[1]),
      Number(m[2]),
      Number(m[3]),
      Number(m[4] || 0),
      Number(m[5] || 0),
      Number(m[6] || 0)
    );
  }

  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) {
    throw new Error(`無效的公曆時間格式: ${isoStr}`);
  }
  return Solar.fromYmdHms(
    d.getFullYear(),
    d.getMonth() + 1,
    d.getDate(),
    d.getHours(),
    d.getMinutes(),
    d.getSeconds()
  );
}

function parseLunarFromString(lunarStr: string): Lunar {
  const m = lunarStr
    .trim()
    .match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:\s+(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?)?/);
  if (!m) {
    throw new Error(`無效的農曆時間格式: ${lunarStr}，範例：2000-5-15 12:00:00`);
  }
  return Lunar.fromYmdHms(
    Number(m[1]),
    Number(m[2]),
    Number(m[3]),
    Number(m[4] || 0),
    Number(m[5] || 0),
    Number(m[6] || 0)
  );
}

function formatHideGans(hideGans: string[], shiShenZhi: string[]) {
  const keys = ["主气", "中气", "余气"];
  const res: Record<string, { 天干: string; 十神: string }> = {};
  for (let i = 0; i < hideGans.length && i < keys.length; i++) {
    res[keys[i]] = {
      天干: hideGans[i],
      十神: shiShenZhi[i] || "",
    };
  }
  return res;
}

function handleGetBaziDetail(args: Record<string, unknown>) {
  const solarDatetime = args.solarDatetime ? String(args.solarDatetime) : undefined;
  const lunarDatetime = args.lunarDatetime ? String(args.lunarDatetime) : undefined;
  const gender = args.gender !== undefined ? Number(args.gender) : 1;
  const sect = args.eightCharProviderSect !== undefined ? Number(args.eightCharProviderSect) : 2;

  if (!solarDatetime && !lunarDatetime) {
    throw new Error("solarDatetime 與 lunarDatetime 必須傳入其中一個");
  }

  let solar: Solar;
  let lunar: Lunar;

  if (solarDatetime) {
    solar = parseSolarFromIso(solarDatetime);
    lunar = solar.getLunar();
  } else {
    lunar = parseLunarFromString(lunarDatetime!);
    solar = lunar.getSolar();
  }

  const eightChar: EightChar = lunar.getEightChar();
  eightChar.setSect(sect === 1 ? 1 : 2);

  const yearGan = eightChar.getYearGan();
  const yearZhi = eightChar.getYearZhi();
  const monthGan = eightChar.getMonthGan();
  const monthZhi = eightChar.getMonthZhi();
  const dayGan = eightChar.getDayGan();
  const dayZhi = eightChar.getDayZhi();
  const timeGan = eightChar.getTimeGan();
  const timeZhi = eightChar.getTimeZhi();

  const yun = eightChar.getYun(gender === 0 ? 0 : 1);
  const daYunList = yun.getDaYun().slice(1, 11).map((dy) => {
    const gz = dy.getGanZhi();
    const gan = gz.slice(0, 1);
    const zhi = gz.slice(1, 2);
    const hideGans = LunarUtil.ZHI_HIDE_GAN[zhi] || [];
    const zhiShiShen = hideGans.map((hg) => LunarUtil.SHI_SHEN[`${dayGan}${hg}`] || "");
    return {
      干支: gz,
      开始年份: dy.getStartYear(),
      结束: dy.getEndYear(),
      天干十神: LunarUtil.SHI_SHEN[`${dayGan}${gan}`] || "",
      地支十神: zhiShiShen,
      地支藏干: hideGans,
      开始年龄: dy.getStartAge(),
      结束年龄: dy.getEndAge(),
    };
  });

  const pad = (n: number) => String(n).padStart(2, "0");

  return {
    性别: gender === 0 ? "女" : "男",
    阳历: `${solar.getYear()}年${solar.getMonth()}月${solar.getDay()}日 ${pad(solar.getHour())}:${pad(solar.getMinute())}:${pad(solar.getSecond())}`,
    农历: `农历${lunar.getYearInGanZhi()}年${lunar.getMonthInChinese()}月${lunar.getDayInChinese()}${lunar.getTimeZhi()}时`,
    八字: `${yearGan}${yearZhi} ${monthGan}${monthZhi} ${dayGan}${dayZhi} ${timeGan}${timeZhi}`,
    生肖: lunar.getYearShengXiao(),
    日主: dayGan,
    年柱: {
      天干: {
        天干: yearGan,
        五行: GAN_WUXING[yearGan] || "",
        阴阳: GAN_YINYANG[yearGan] || "",
        十神: eightChar.getYearShiShenGan(),
      },
      地支: {
        地支: yearZhi,
        五行: ZHI_WUXING[yearZhi] || "",
        阴阳: ZHI_YINYANG[yearZhi] || "",
        藏干: formatHideGans(eightChar.getYearHideGan(), eightChar.getYearShiShenZhi()),
      },
      纳音: eightChar.getYearNaYin(),
      旬: eightChar.getYearXun(),
      空亡: eightChar.getYearXunKong(),
      星运: eightChar.getYearDiShi(),
      自坐: LunarUtil.CHANG_SHENG[`${yearGan}${yearZhi}`] || "",
    },
    月柱: {
      天干: {
        天干: monthGan,
        五行: GAN_WUXING[monthGan] || "",
        阴阳: GAN_YINYANG[monthGan] || "",
        十神: eightChar.getMonthShiShenGan(),
      },
      地支: {
        地支: monthZhi,
        五行: ZHI_WUXING[monthZhi] || "",
        阴阳: ZHI_YINYANG[monthZhi] || "",
        藏干: formatHideGans(eightChar.getMonthHideGan(), eightChar.getMonthShiShenZhi()),
      },
      纳音: eightChar.getMonthNaYin(),
      旬: eightChar.getMonthXun(),
      空亡: eightChar.getMonthXunKong(),
      星运: eightChar.getMonthDiShi(),
      自坐: LunarUtil.CHANG_SHENG[`${monthGan}${monthZhi}`] || "",
    },
    日柱: {
      天干: {
        天干: dayGan,
        五行: GAN_WUXING[dayGan] || "",
        阴阳: GAN_YINYANG[dayGan] || "",
      },
      地支: {
        地支: dayZhi,
        五行: ZHI_WUXING[dayZhi] || "",
        阴阳: ZHI_YINYANG[dayZhi] || "",
        藏干: formatHideGans(eightChar.getDayHideGan(), eightChar.getDayShiShenZhi()),
      },
      纳音: eightChar.getDayNaYin(),
      旬: eightChar.getDayXun(),
      空亡: eightChar.getDayXunKong(),
      星运: eightChar.getDayDiShi(),
      自坐: LunarUtil.CHANG_SHENG[`${dayGan}${dayZhi}`] || "",
    },
    时柱: {
      天干: {
        天干: timeGan,
        五行: GAN_WUXING[timeGan] || "",
        阴阳: GAN_YINYANG[timeGan] || "",
        十神: eightChar.getTimeShiShenGan(),
      },
      地支: {
        地支: timeZhi,
        五行: ZHI_WUXING[timeZhi] || "",
        阴阳: ZHI_YINYANG[timeZhi] || "",
        藏干: formatHideGans(eightChar.getTimeHideGan(), eightChar.getTimeShiShenZhi()),
      },
      纳音: eightChar.getTimeNaYin(),
      旬: eightChar.getTimeXun(),
      空亡: eightChar.getTimeXunKong(),
      星运: eightChar.getTimeDiShi(),
      自坐: LunarUtil.CHANG_SHENG[`${timeGan}${timeZhi}`] || "",
    },
    胎元: eightChar.getTaiYuan(),
    胎息: eightChar.getTaiXi(),
    命宫: eightChar.getMingGong(),
    身宫: eightChar.getShenGong(),
    大运: {
      起运年龄: yun.getStartYear(),
      起运日期: yun.getStartSolar().toYmd(),
      大运: daYunList,
    },
  };
}

function handleGetSolarTimes(args: Record<string, unknown>) {
  const bazi = String(args.bazi || "").trim();
  const parts = bazi.split(/\s+/);
  if (parts.length !== 4) {
    throw new Error("八字格式錯誤，請依年柱、月柱、日柱、時柱以空格分隔，例如：戊寅 己未 己卯 辛未");
  }
  const [yearGanZhi, monthGanZhi, dayGanZhi, timeGanZhi] = parts;
  const solars = Solar.fromBaZi(yearGanZhi, monthGanZhi, dayGanZhi, timeGanZhi, 2, 1800);
  const pad = (n: number) => String(n).padStart(2, "0");
  return solars.map(
    (s) =>
      `${s.getYear()}-${pad(s.getMonth())}-${pad(s.getDay())} ${pad(s.getHour())}:${pad(s.getMinute())}:${pad(s.getSecond())}`
  );
}

function handleGetChineseCalendar(args: Record<string, unknown>) {
  const solarDatetime = args.solarDatetime ? String(args.solarDatetime) : undefined;
  const solar = parseSolarFromIso(solarDatetime);
  const lunar = solar.getLunar();
  const eightChar = lunar.getEightChar();

  return {
    公历: `${solar.getYear()}年${solar.getMonth()}月${solar.getDay()}日 星期${solar.getWeekInChinese()}`,
    农历: `农历${lunar.getYearInGanZhi()}年${lunar.getMonthInChinese()}月${lunar.getDayInChinese()}`,
    干支: `${eightChar.getYear()} ${eightChar.getMonth()} ${eightChar.getDay()}`,
    生肖: lunar.getYearShengXiao(),
    纳音: eightChar.getDayNaYin(),
    节气: lunar.getJieQi() || lunar.getPrevJieQi(true).getName(),
    二十八宿: `${lunar.getXiu()}${lunar.getZheng()}${lunar.getAnimal()}${lunar.getXiuLuck()}`,
    彭祖百忌: `${lunar.getPengZuGan()} ${lunar.getPengZuZhi()}`,
    喜神方位: lunar.getDayPositionXiDesc(),
    阳贵神方位: lunar.getDayPositionYangGuiDesc(),
    阴贵神方位: lunar.getDayPositionYinGuiDesc(),
    福神方位: lunar.getDayPositionFuDesc(),
    财神方位: lunar.getDayPositionCaiDesc(),
    冲煞: `冲${lunar.getDayChongDesc()}煞${lunar.getDaySha()}`,
    宜: lunar.getDayYi().join(","),
    忌: lunar.getDayJi().join(","),
  };
}

function jsonRpcOk(id: unknown, result: unknown, sessionId?: string): Response {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...CORS_HEADERS,
  };
  if (sessionId) {
    headers["Mcp-Session-Id"] = sessionId;
  }
  return new Response(
    JSON.stringify({
      jsonrpc: "2.0",
      id: id ?? null,
      result,
    }),
    { status: 200, headers }
  );
}

function jsonRpcErr(id: unknown, code: number, message: string, status = 200): Response {
  return new Response(
    JSON.stringify({
      jsonrpc: "2.0",
      id: id ?? null,
      error: { code, message },
    }),
    {
      status,
      headers: {
        "Content-Type": "application/json",
        ...CORS_HEADERS,
      },
    }
  );
}

export default {
  async fetch(request: Request, _env: Env): Promise<Response> {
    const url = new URL(request.url);
    const pathname = url.pathname.replace(/\/+$/, "") || "/";

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (pathname === "/healthz" || pathname === "/") {
      return new Response(
        JSON.stringify(
          {
            status: "ok",
            service: "bazi-mcp",
            version: "1.0.0",
            transport: "streamable-http-jsonrpc",
            tools: ["getBaziDetail", "getSolarTimes", "getChineseCalendar"],
          },
          null,
          2
        ),
        {
          status: 200,
          headers: { "Content-Type": "application/json", ...CORS_HEADERS },
        }
      );
    }

    if (pathname === "/mcp" || pathname === "/sse") {
      if (request.method === "GET") {
        return new Response("Method Not Allowed", {
          status: 405,
          headers: {
            Allow: "POST, DELETE, OPTIONS",
            ...CORS_HEADERS,
          },
        });
      }

      if (request.method === "DELETE") {
        return new Response(null, { status: 204, headers: CORS_HEADERS });
      }

      if (request.method !== "POST") {
        return new Response("Method Not Allowed", { status: 405, headers: CORS_HEADERS });
      }

      let payload: Record<string, unknown>;
      try {
        payload = (await request.json()) as Record<string, unknown>;
      } catch {
        return jsonRpcErr(null, -32700, "Parse error: Invalid JSON", 400);
      }

      const id = payload.id;
      const method = String(payload.method || "");
      const params = (payload.params as Record<string, unknown>) || {};

      if (id === undefined || (id === null && method.startsWith("notifications/"))) {
        return new Response(null, { status: 202, headers: CORS_HEADERS });
      }

      const incomingSessionId = request.headers.get("Mcp-Session-Id");
      const sessionId = incomingSessionId || crypto.randomUUID();

      if (method === "initialize") {
        const clientVersion =
          typeof params.protocolVersion === "string" ? params.protocolVersion : "2025-03-26";
        return jsonRpcOk(
          id,
          {
            protocolVersion: clientVersion,
            capabilities: {
              tools: {
                listChanged: false,
              },
            },
            serverInfo: {
              name: "bazi-mcp",
              version: "1.0.0",
            },
          },
          sessionId
        );
      }

      if (method === "ping") {
        return jsonRpcOk(id, {}, sessionId);
      }

      if (method === "tools/list") {
        return jsonRpcOk(id, { tools: TOOLS }, sessionId);
      }

      if (method === "tools/call") {
        const toolName = String(params.name || "");
        const toolArgs = (params.arguments as Record<string, unknown>) || {};

        try {
          let resultObj: unknown;
          if (toolName === "getBaziDetail") {
            resultObj = handleGetBaziDetail(toolArgs);
          } else if (toolName === "getSolarTimes") {
            resultObj = handleGetSolarTimes(toolArgs);
          } else if (toolName === "getChineseCalendar") {
            resultObj = handleGetChineseCalendar(toolArgs);
          } else {
            throw new Error(`Unknown tool: ${toolName}`);
          }

          return jsonRpcOk(
            id,
            {
              content: [{ type: "text", text: JSON.stringify(resultObj, null, 2) }],
              isError: false,
            },
            sessionId
          );
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          return jsonRpcOk(
            id,
            {
              content: [{ type: "text", text: `執行工具失敗: ${message}` }],
              isError: true,
            },
            sessionId
          );
        }
      }

      return jsonRpcErr(id, -32601, `Method not found: ${method}`);
    }

    return new Response("Not Found. Use /mcp for MCP endpoint.", {
      status: 404,
      headers: CORS_HEADERS,
    });
  },
};
