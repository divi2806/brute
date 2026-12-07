"use client";

import React, { useMemo, useState, useRef, useEffect, useCallback } from "react";
import { createChart, ColorType, IChartApi, ISeriesApi, CandlestickSeries, HistogramSeries, LineSeries, createSeriesMarkers } from "lightweight-charts";
import { loadMarketHistory, type History } from "@/lib/market-history";
import { MARKETS, type Candle } from "@/lib/feeds";
import { formatUsd } from "@/lib/utils";
import { 
  ChevronUp, 
  ChevronDown, 
  Target, 
  TrendingUp, 
  Paintbrush, 
  Type, 
  Ruler, 
  Search, 
  Lock, 
  Unlock, 
  Trash2,
  CandlestickChart, SlidersHorizontal, LineChart
} from "lucide-react";

interface ChartProps {
  marketKey: string;
  symbol: string;
  currentPrice: number;
  currentPriceTime: number;
  activePosition: any;
}

interface EnhancedCandle extends Candle {
  rsi?: number;
}

function candlesWithRsi(candles: Candle[]): EnhancedCandle[] {
  const period = 14;
  let gain = 0;
  let loss = 0;
  return candles.map((candle, index) => {
    if (index === 0) return candle;
    const change = candle.close - candles[index - 1].close;
    const up = Math.max(change, 0);
    const down = Math.max(-change, 0);
    if (index <= period) {
      gain += up / period;
      loss += down / period;
    } else {
      gain = (gain * (period - 1) + up) / period;
      loss = (loss * (period - 1) + down) / period;
    }
    if (index < period) return candle;
    const rsi = loss === 0 ? (gain === 0 ? 50 : 100) : 100 - 100 / (1 + gain / loss);
    return { ...candle, rsi };
  });
}

// Indicator Calculation Helpers
function calculateSma(data: any[], period: number) {
  const sma = [];
  if (data.length < period) return [];
  for (let i = period - 1; i < data.length; i++) {
    let sum = 0;
    for (let j = 0; j < period; j++) {
      sum += data[i - j].close;
    }
    sma.push({ time: data[i].time, value: sum / period });
  }
  return sma;
}

function calculateEma(data: any[], period: number) {
  const ema = [];
  if (data.length < period) return [];

  // Start with SMA for first EMA value
  let sum = 0;
  for (let i = 0; i < period; i++) {
    sum += data[i].close;
  }
  let currentEma = sum / period;
  ema.push({ time: data[period - 1].time, value: currentEma });

  const multiplier = 2 / (period + 1);

  for (let i = period; i < data.length; i++) {
    currentEma = (data[i].close - currentEma) * multiplier + currentEma;
    ema.push({ time: data[i].time, value: currentEma });
  }
  return ema;
}

function calculateBollingerBands(data: any[], period: number, multiplier: number) {
  const basis = [];
  const upper = [];
  const lower = [];

  if (data.length < period) return { basis: [], upper: [], lower: [] };

  for (let i = period - 1; i < data.length; i++) {
    let sum = 0;
    for (let j = 0; j < period; j++) {
      sum += data[i - j].close;
    }
    const sma = sum / period;

    let varianceSum = 0;
    for (let j = 0; j < period; j++) {
      varianceSum += Math.pow(data[i - j].close - sma, 2);
    }
    const stdDev = Math.sqrt(varianceSum / period);

    basis.push({ time: data[i].time, value: sma });
    upper.push({ time: data[i].time, value: sma + multiplier * stdDev });
    lower.push({ time: data[i].time, value: sma - multiplier * stdDev });
  }

  return { basis, upper, lower };
}

export function TradingChart({ marketKey, symbol, currentPrice: oraclePrice, currentPriceTime: oracleTime, activePosition }: ChartProps) {
  const [resolution, setResolution] = useState(15);
  const [lineMode, setLineMode] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const closeLine = useRef<ISeriesApi<"Line"> | null>(null);
  const [source,setSource] = useState<History["source"]>("Pyth Benchmarks");
  const currentPrice = source === "Pyth Benchmarks" ? oraclePrice : 0;
  const currentPriceTime = source === "Pyth Benchmarks" ? oracleTime : 0;
  const [hoveredCandle, setHoveredCandle] = useState<Candle | null>(null);
  const [lastTick, setLastTick] = useState<{
    direction: "up" | "down" | "flat";
    price: number;
    publishTime: number;
  } | null>(null);

  // Indicators toggle
  const [activeIndicators, setActiveIndicators] = useState<string[]>([]);
  const [showIndicatorsMenu, setShowIndicatorsMenu] = useState(false);


  // Side toolbar & collapsible legend states
  const [selectedTool, setSelectedTool] = useState<string>("crosshair");
  const [isLocked, setIsLocked] = useState<boolean>(false);
  const [showDetails, setShowDetails] = useState<boolean>(true);

  const mainContainerRef = useRef<HTMLDivElement>(null);
  const rsiContainerRef = useRef<HTMLDivElement>(null);

  const mainChartRef = useRef<IChartApi | null>(null);
  const rsiChartRef = useRef<IChartApi | null>(null);

  const candleSeriesRef = useRef<ISeriesApi<"Candlestick"> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<"Histogram"> | null>(null);
  const rsiSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);

  // Indicator refs
  const smaSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const emaSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const bbBasisSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const bbUpperSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);
  const bbLowerSeriesRef = useRef<ISeriesApi<"Line"> | null>(null);

  // Manage base historical candles as state
  const [historicalData, setHistoricalData] = useState<EnhancedCandle[]>([]);
  const [historyState, setHistoryState] = useState<"loading" | "ready" | "unavailable">("loading");
  const [historyDelayed, setHistoryDelayed] = useState(false);
  const [historyAttempt, setHistoryAttempt] = useState(0);
  const previousLivePriceRef = useRef(0);

  useEffect(() => {
    if (!currentPrice || !currentPriceTime) return;

    const previousPrice = previousLivePriceRef.current;
    const direction =
      previousPrice === 0 || currentPrice === previousPrice
        ? "flat"
        : currentPrice > previousPrice
          ? "up"
          : "down";

    previousLivePriceRef.current = currentPrice;
    setLastTick({ direction, price: currentPrice, publishTime: currentPriceTime });
  }, [currentPrice, currentPriceTime]);

  // 1. Load real historical OHLC from Pyth Benchmarks.
  useEffect(() => {
    let cancelled = false;
    setHistoryState("loading");
    setHoveredCandle(null);
    setHistoricalData([]);

    async function loadCandles(refresh = false) {
      try {
        const market = MARKETS.find(item => item.key === marketKey);
        if (!market) throw new Error("Unknown market");
        const history = await loadMarketHistory(market, resolution, 800);
        const formattedBase = candlesWithRsi(history.candles);
        if (!cancelled) {
          setSource(history.source);
          setHistoryDelayed(false);
          setHistoryState("ready");
          setHistoricalData(formattedBase);
        }
      } catch (error) {
        console.warn("Unable to load Pyth Benchmark candles.", error);
        if (!cancelled && refresh) setHistoryDelayed(true);
        if (!cancelled && !refresh) setHistoryState("unavailable");
      }
    }

    loadCandles();
    const timer = window.setInterval(() => { if (!document.hidden) loadCandles(true); }, 61000);
    return () => {
      window.clearInterval(timer);
      cancelled = true;
    };
  }, [marketKey, resolution, historyAttempt]);

  useEffect(() => {
    if (!currentPrice || !currentPriceTime || source !== "Pyth Benchmarks") return;
    const bucket = Math.floor(currentPriceTime / (resolution * 60)) * resolution * 60;
    setHistoricalData(previous => {
      const last = previous.at(-1);
      if (!last || bucket < last.time) return previous;
      if (bucket === last.time) {
        const bar = { ...last, high: Math.max(last.high, currentPrice), low: Math.min(last.low, currentPrice), close: currentPrice };
        return candlesWithRsi([...previous.slice(0, -1), bar]);
      }
      return candlesWithRsi([...previous.slice(1), { time: bucket, open: currentPrice, high: currentPrice, low: currentPrice, close: currentPrice, volume: null }]);
    });
  }, [currentPrice, currentPriceTime, resolution, source]);

  // Construct live latest candle for the stats overlay
  const liveLatestCandle = useMemo(() => {
    if (historicalData.length === 0) return null;
    const lastHistCandle = historicalData[historicalData.length - 1];
    const close = currentPrice || lastHistCandle.close;
    const high = Math.max(lastHistCandle.high, close);
    const low = Math.min(lastHistCandle.low, close);
    
    return {
      ...lastHistCandle,
      high,
      low,
      close,
    };
  }, [historicalData, currentPrice, currentPriceTime]);

  const activeCandle = hoveredCandle || liveLatestCandle;

  // 2. Initialize Charts
  useEffect(() => {
    if (!mainContainerRef.current || !rsiContainerRef.current) return;

    const width = mainContainerRef.current.clientWidth;

    // Main Candlestick Chart
    const mainChart = createChart(mainContainerRef.current, {
      width,
      height: 410,
      layout: {
        background: { type: ColorType.Solid, color: "#0b0e12" },
        textColor: "#a5a5a5",
        fontFamily: "IBM Plex Mono, monospace",
      },
      grid: {
        vertLines: { color: "rgba(168, 168, 168, 0.09)" },
        horzLines: { color: "rgba(168, 168, 168, 0.09)" },
      },
      crosshair: {
        vertLine: { color: "#707070", width: 1, style: 3 },
        horzLine: { color: "#707070", width: 1, style: 3 },
      },
      timeScale: {
        borderColor: "rgba(162, 162, 162, 0.15)",
        timeVisible: true,
        secondsVisible: false,
      },
    });

    // Volume Overlay in Main Chart
    const volumeSeries = mainChart.addSeries(HistogramSeries, {
      color: "rgba(145, 145, 145, 0.2)",
      priceFormat: { type: "volume" },
      priceScaleId: "", // overlays volume
    });

    volumeSeries.priceScale().applyOptions({
      scaleMargins: {
        top: 0.75, // volume takes bottom 25%
        bottom: 0,
      },
    });

    // Candlesticks
    closeLine.current = mainChart.addSeries(LineSeries, { color: "#ddd", lineWidth: 2, visible: false });
    const candleSeries = mainChart.addSeries(CandlestickSeries, {
      upColor: "#71c34f",
      downColor: "#ee645a",
      borderVisible: true,
      borderUpColor: "#71c34f",
      borderDownColor: "#ee645a",
      wickUpColor: "#71c34f",
      wickDownColor: "#ee645a",
    });

    // Indicator Lines (integer linewidth values for typecheck compatibility)
    const smaSeries = mainChart.addSeries(LineSeries, {
      color: "#d0d0d0",
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
    });

    const emaSeries = mainChart.addSeries(LineSeries, {
      color: "#bfbfbf",
      lineStyle: 2,
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
    });

    const bbBasisSeries = mainChart.addSeries(LineSeries, {
      color: "#b0b0b0",
      lineWidth: 1,
      lineStyle: 2, // dashed
      priceLineVisible: false,
      lastValueVisible: false,
    });
    
    const bbUpperSeries = mainChart.addSeries(LineSeries, {
      color: "#858585",
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
    });

    const bbLowerSeries = mainChart.addSeries(LineSeries, {
      color: "#858585",
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
    });

    // RSI Sub-Chart
    const rsiChart = createChart(rsiContainerRef.current, {
      width,
      height: 70,
      layout: {
        background: { type: ColorType.Solid, color: "#0b0e12" },
        textColor: "#a5a5a5",
        fontFamily: "IBM Plex Mono, monospace",
      },
      grid: {
        vertLines: { color: "rgba(168, 168, 168, 0.07)" },
        horzLines: { color: "rgba(168, 168, 168, 0.07)" },
      },
      crosshair: {
        vertLine: { color: "#707070", width: 1, style: 3 },
        horzLine: { color: "#707070", width: 1, style: 3 },
      },
      timeScale: {
        borderColor: "rgba(162, 162, 162, 0.15)",
        timeVisible: true,
      },
    });

    const rsiSeries = rsiChart.addSeries(LineSeries, {
      color: "#707070",
      lineWidth: 1,
    });

    // Setup refs
    mainChartRef.current = mainChart;
    rsiChartRef.current = rsiChart;
    candleSeriesRef.current = candleSeries;
    volumeSeriesRef.current = volumeSeries;
    rsiSeriesRef.current = rsiSeries;

    smaSeriesRef.current = smaSeries;
    emaSeriesRef.current = emaSeries;
    bbBasisSeriesRef.current = bbBasisSeries;
    bbUpperSeriesRef.current = bbUpperSeries;
    bbLowerSeriesRef.current = bbLowerSeries;

    // Sync Time Scales
    let isSyncing = false;
    mainChart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
      if (isSyncing || !range) return;
      isSyncing = true;
      rsiChart.timeScale().setVisibleLogicalRange(range);
      isSyncing = false;
      window.dispatchEvent(new CustomEvent("chart-scroll-or-zoom"));
    });

    rsiChart.timeScale().subscribeVisibleLogicalRangeChange((range) => {
      if (isSyncing || !range) return;
      isSyncing = true;
      mainChart.timeScale().setVisibleLogicalRange(range);
      isSyncing = false;
      window.dispatchEvent(new CustomEvent("chart-scroll-or-zoom"));
    });

    // Tooltip updates
    mainChart.subscribeCrosshairMove((param) => {
      if (!param.time || !param.point) {
        setHoveredCandle(null);
        return;
      }
      const data = param.seriesData.get(candleSeries) as any;
      const volData = param.seriesData.get(volumeSeries) as any;

      if (data) {
        setHoveredCandle({
          time: Number(param.time),
          open: data.open,
          high: data.high,
          low: data.low,
          close: data.close,
          volume: volData?.value ?? null,
        });
      }
    });

    // Resize Handler
    const handleResize = () => {
      const containerWidth = mainContainerRef.current?.clientWidth ?? width;
      if (!containerWidth) return;
      mainChart.applyOptions({ width: containerWidth, height: Math.round(Math.max(300, Math.min(window.innerHeight * 0.54, 530))) });
      rsiChart.applyOptions({ width: containerWidth });
    };

    const observer = new ResizeObserver(handleResize);
    observer.observe(mainContainerRef.current);

    return () => {
      observer.disconnect();
      mainChart.remove();
      rsiChart.remove();
      markersPluginRef.current = null;
    };
  }, []);

  // Drawing Canvas States & Refs
  const [drawings, setDrawings] = useState<any[]>([]);
  const drawingCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeDrawingRef = useRef<any | null>(null);

  // Redraw drawing canvas aligned to price & timescale coordinates
  const drawCanvas = useCallback(() => {
    const canvas = drawingCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Synchronize canvas size to container client bounds
    const containerWidth = mainContainerRef.current?.clientWidth || 600;
    canvas.width = containerWidth;
    canvas.height = mainContainerRef.current?.clientHeight || 350;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const chart = mainChartRef.current;
    const series = candleSeriesRef.current;
    if (!chart || !series) return;

    const getCoords = (p: { time: number; price: number }) => {
      const x = chart.timeScale().timeToCoordinate(p.time as any);
      const y = series.priceToCoordinate(p.price);
      return { x, y };
    };

    const allDrawings = [...drawings];
    if (activeDrawingRef.current) {
      allDrawings.push(activeDrawingRef.current);
    }

    allDrawings.forEach((d) => {
      if (d.type === "trendline") {
        if (d.points.length < 2) return;
        const p1 = getCoords(d.points[0]);
        const p2 = getCoords(d.points[1]);
        if (p1.x === null || p1.y === null || p2.x === null || p2.y === null) return;

        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.strokeStyle = "#707070";
        ctx.lineWidth = 2.5;
        ctx.shadowColor = "rgba(26, 26, 26, 0.15)";
        ctx.shadowBlur = 4;
        ctx.stroke();
        ctx.shadowBlur = 0;
      } else if (d.type === "brush") {
        if (d.points.length < 1) return;
        ctx.beginPath();
        d.points.forEach((p: any, idx: number) => {
          const coords = getCoords(p);
          if (coords.x === null || coords.y === null) return;
          if (idx === 0) {
            ctx.moveTo(coords.x, coords.y);
          } else {
            ctx.lineTo(coords.x, coords.y);
          }
        });
        ctx.strokeStyle = "#717171";
        ctx.lineWidth = 3;
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.shadowColor = "rgba(113, 113, 113, 0.4)";
        ctx.shadowBlur = 4;
        ctx.stroke();
        ctx.shadowBlur = 0;
      } else if (d.type === "text") {
        const coords = getCoords(d.points[0]);
        if (coords.x === null || coords.y === null) return;

        ctx.font = "bold 10px Figtree, sans-serif";
        const labelText = d.text || "";
        const textWidth = ctx.measureText(labelText).width;

        // Draw badge background
        ctx.fillStyle = "rgba(85, 85, 85, 0.9)"; // Deep purple badge
        ctx.fillRect(coords.x - 5, coords.y - 12, textWidth + 10, 16);
        ctx.strokeStyle = "rgba(164, 164, 164, 0.6)";
        ctx.strokeRect(coords.x - 5, coords.y - 12, textWidth + 10, 16);

        // Draw text
        ctx.fillStyle = "#ffffff";
        ctx.fillText(labelText, coords.x, coords.y);
      } else if (d.type === "ruler") {
        if (d.points.length < 2) return;
        const p1 = getCoords(d.points[0]);
        const p2 = getCoords(d.points[1]);
        if (p1.x === null || p1.y === null || p2.x === null || p2.y === null) return;

        // Shaded rectangle
        ctx.fillStyle = "rgba(123, 123, 123, 0.15)";
        ctx.fillRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);
        ctx.strokeStyle = "#d0d0d0";
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.strokeRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);
        ctx.setLineDash([]); // reset

        // Calculate changes
        const priceChange = d.points[1].price - d.points[0].price;
        const priceChangePct = (priceChange / d.points[0].price) * 100;
        
        ctx.font = "bold 10px monospace";
        ctx.fillStyle = priceChange >= 0 ? "#ededed" : "#969696";
        const labelText = `${priceChange >= 0 ? "▲" : "▼"} ${priceChange.toFixed(2)} (${priceChange >= 0 ? "+" : ""}${priceChangePct.toFixed(2)}%)`;
        ctx.fillText(labelText, Math.min(p1.x, p2.x) + 4, Math.min(p1.y, p2.y) - 6);
      }
    });
  }, [drawings]);

  // Canvas Mouse Event Handlers
  const handleMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (selectedTool === "crosshair" || isLocked) return;
    
    const canvas = drawingCanvasRef.current;
    const chart = mainChartRef.current;
    const series = candleSeriesRef.current;
    if (!canvas || !chart || !series) return;

    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const time = chart.timeScale().coordinateToTime(x);
    const price = series.coordinateToPrice(y);
    if (!time || !price) return;

    const timestamp = Number(time);

    if (selectedTool === "trendline") {
      activeDrawingRef.current = {
        id: crypto.randomUUID(),
        type: "trendline",
        points: [
          { time: timestamp, price },
          { time: timestamp, price }
        ]
      };
    } else if (selectedTool === "brush") {
      activeDrawingRef.current = {
        id: crypto.randomUUID(),
        type: "brush",
        points: [{ time: timestamp, price }]
      };
    } else if (selectedTool === "text") {
      const label = prompt("Enter text annotation:");
      if (label) {
        setDrawings((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            type: "text",
            points: [{ time: timestamp, price }],
            text: label
          }
        ]);
      }
    } else if (selectedTool === "ruler") {
      activeDrawingRef.current = {
        id: "ruler",
        type: "ruler",
        points: [
          { time: timestamp, price },
          { time: timestamp, price }
        ]
      };
    }
    
    drawCanvas();
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!activeDrawingRef.current) return;
    
    const canvas = drawingCanvasRef.current;
    const chart = mainChartRef.current;
    const series = candleSeriesRef.current;
    if (!canvas || !chart || !series) return;

    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    const time = chart.timeScale().coordinateToTime(x);
    const price = series.coordinateToPrice(y);
    if (!time || !price) return;

    const timestamp = Number(time);

    if (activeDrawingRef.current.type === "trendline" || activeDrawingRef.current.type === "ruler") {
      activeDrawingRef.current.points[1] = { time: timestamp, price };
    } else if (activeDrawingRef.current.type === "brush") {
      activeDrawingRef.current.points.push({ time: timestamp, price });
    }

    drawCanvas();
  };

  const handleMouseUp = () => {
    if (!activeDrawingRef.current) return;
    
    // Save completed drawing to state (except ruler, which we clear on release)
    if (activeDrawingRef.current.type !== "ruler") {
      setDrawings((prev) => [...prev, activeDrawingRef.current!]);
    }
    
    activeDrawingRef.current = null;
    drawCanvas();
  };

  // Re-draw drawing canvas when drawings list, historical candles, or scroll events fire
  useEffect(() => {
    drawCanvas();
  }, [drawings, historicalData, drawCanvas]);

  useEffect(() => {
    const handleScrollOrZoom = () => {
      drawCanvas();
    };
    window.addEventListener("chart-scroll-or-zoom", handleScrollOrZoom);
    return () => window.removeEventListener("chart-scroll-or-zoom", handleScrollOrZoom);
  }, [drawCanvas]);

  const latestLoadedTimeRef = useRef<number>(0);

  // 3. Load data and updates into TradingView series (setData has custom cast to any for brand safety)
  useEffect(() => {
    if (!candleSeriesRef.current || !volumeSeriesRef.current || !rsiSeriesRef.current || historicalData.length === 0) return;

    const baseData = historicalData;

    candleSeriesRef.current.setData(
      baseData.map((d) => ({
        time: d.time as any,
        open: d.open,
        high: d.high,
        low: d.low,
        close: d.close,
      }))
    );

    volumeSeriesRef.current.setData(
      baseData.map((d) => d.volume === null ? { time: d.time as any } : ({
        time: d.time as any,
        value: d.volume,
        color: d.close >= d.open ? "rgba(145, 145, 145, 0.25)" : "rgba(104, 104, 104, 0.25)",
      }))
    );

    rsiSeriesRef.current.setData(
      baseData.flatMap(d => d.rsi === undefined ? [] : [{ time: d.time as any, value: d.rsi }])
    );

    // Apply indicators data
    if (smaSeriesRef.current) {
      if (activeIndicators.includes("SMA")) {
        smaSeriesRef.current.setData(calculateSma(baseData, 9).map(d => ({ ...d, time: d.time as any })));
      } else {
        smaSeriesRef.current.setData([]);
      }
    }

    if (emaSeriesRef.current) {
      if (activeIndicators.includes("EMA")) {
        emaSeriesRef.current.setData(calculateEma(baseData, 21).map(d => ({ ...d, time: d.time as any })));
      } else {
        emaSeriesRef.current.setData([]);
      }
    }

    if (bbBasisSeriesRef.current && bbUpperSeriesRef.current && bbLowerSeriesRef.current) {
      if (activeIndicators.includes("BB")) {
        const bb = calculateBollingerBands(baseData, 20, 2);
        bbBasisSeriesRef.current.setData(bb.basis.map(d => ({ ...d, time: d.time as any })));
        bbUpperSeriesRef.current.setData(bb.upper.map(d => ({ ...d, time: d.time as any })));
        bbLowerSeriesRef.current.setData(bb.lower.map(d => ({ ...d, time: d.time as any })));
      } else {
        bbBasisSeriesRef.current.setData([]);
        bbUpperSeriesRef.current.setData([]);
        bbLowerSeriesRef.current.setData([]);
      }
    }

    latestLoadedTimeRef.current = baseData[baseData.length - 1].time;
  }, [historicalData, activeIndicators]);

  // 4. Update the real-time price tick on the latest candle (Fast sub-second update, NO React re-render of base chart)
  useEffect(() => {
    if (
      !candleSeriesRef.current ||
      !volumeSeriesRef.current ||
      !rsiSeriesRef.current ||
      historicalData.length === 0
    ) {
      return;
    }

    const lastHistCandle = historicalData[historicalData.length - 1];

    // Safely skip update if data scale is shifting (prevents "raw time must be greater than previous time" crash)
    if (latestLoadedTimeRef.current !== lastHistCandle.time) {
      return;
    }

    const close = currentPrice || lastHistCandle.close;
    const high = Math.max(lastHistCandle.high, close);
    const low = Math.min(lastHistCandle.low, close);

    candleSeriesRef.current.update({
      time: lastHistCandle.time as any,
      open: lastHistCandle.open,
      high,
      low,
      close,
    });

    const liveVolume = lastHistCandle.volume;

    volumeSeriesRef.current.update(liveVolume === null ? { time: lastHistCandle.time as any } : {
      time: lastHistCandle.time as any,
      value: liveVolume,
      color: close >= lastHistCandle.open ? "rgba(145, 145, 145, 0.25)" : "rgba(104, 104, 104, 0.25)",
    });

    if (activeIndicators.includes("SMA") && smaSeriesRef.current && historicalData.length >= 9) {
      let sum = 0;
      for (let j = 1; j < 9; j++) {
        sum += historicalData[historicalData.length - 1 - j].close;
      }
      sum += close;
      smaSeriesRef.current.update({
        time: lastHistCandle.time as any,
        value: sum / 9,
      });
    }

    if (activeIndicators.includes("EMA") && emaSeriesRef.current && historicalData.length >= 21) {
      const emaHistory = calculateEma(historicalData.slice(0, -1), 21);
      if (emaHistory.length > 0) {
        const prevEma = emaHistory[emaHistory.length - 1].value;
        const multiplier = 2 / (21 + 1);
        const liveEma = (close - prevEma) * multiplier + prevEma;
        emaSeriesRef.current.update({
          time: lastHistCandle.time as any,
          value: liveEma,
        });
      }
    }

    if (activeIndicators.includes("BB") && bbBasisSeriesRef.current && bbUpperSeriesRef.current && bbLowerSeriesRef.current && historicalData.length >= 20) {
      let sum = 0;
      for (let j = 1; j < 20; j++) {
        sum += historicalData[historicalData.length - 1 - j].close;
      }
      sum += close;
      const sma = sum / 20;

      let varianceSum = 0;
      for (let j = 1; j < 20; j++) {
        varianceSum += Math.pow(historicalData[historicalData.length - 1 - j].close - sma, 2);
      }
      varianceSum += Math.pow(close - sma, 2);
      const stdDev = Math.sqrt(varianceSum / 20);

      bbBasisSeriesRef.current.update({ time: lastHistCandle.time as any, value: sma });
      bbUpperSeriesRef.current.update({ time: lastHistCandle.time as any, value: sma + 2 * stdDev });
      bbLowerSeriesRef.current.update({ time: lastHistCandle.time as any, value: sma - 2 * stdDev });
    }
  }, [currentPrice, currentPriceTime, historicalData, activeIndicators]);

  const priceLineRef = useRef<any>(null);
  const markersPluginRef = useRef<any>(null);

  // Manage Active Position markers & horizontal entry line
  useEffect(() => {
    if (!candleSeriesRef.current || historicalData.length === 0) return;

    if (priceLineRef.current) {
      candleSeriesRef.current.removePriceLine(priceLineRef.current);
      priceLineRef.current = null;
    }

    const markers: any[] = [];

    if (activePosition) {
      const entry = Number(activePosition.entryPriceMicroUsd) / 1_000_000;
      const side = activePosition.side === 0 ? "long" : "short";

      priceLineRef.current = candleSeriesRef.current.createPriceLine({
        price: entry,
        color: side === "long" ? "#ededed" : "#969696",
        lineWidth: 1,
        lineStyle: 2, // dashed
        axisLabelVisible: true,
        title: `${side.toUpperCase()} Entry`,
      });

      const openTime = Number(activePosition.openedAt);
      
      // Find candle with closest time
      let closestCandleTime = 0;
      let minDiff = Infinity;
      historicalData.forEach((d) => {
        const diff = Math.abs(Number(d.time) - openTime);
        if (diff < minDiff) {
          minDiff = diff;
          closestCandleTime = Number(d.time);
        }
      });

      if (closestCandleTime > 0) {
        markers.push({
          time: closestCandleTime as any,
          position: side === "long" ? "belowBar" : "aboveBar",
          color: side === "long" ? "#ededed" : "#969696",
          shape: side === "long" ? "arrowUp" : "arrowDown",
          text: `${side.toUpperCase()} @ ${formatUsd(entry)}`,
        });
      }
    }

    if (markersPluginRef.current) {
      markersPluginRef.current.setMarkers(markers);
    } else {
      markersPluginRef.current = createSeriesMarkers(candleSeriesRef.current, markers);
    }
  }, [activePosition, historicalData]);

  useEffect(() => {
    candleSeriesRef.current?.applyOptions({ visible: !lineMode });
    closeLine.current?.applyOptions({ visible: lineMode });
    if (lineMode) closeLine.current?.setData(historicalData.map(bar => ({ time: bar.time as any, value: bar.close })));
  }, [lineMode, historicalData]);

  useEffect(() => {
    if (lineMode && liveLatestCandle) closeLine.current?.update({ time: liveLatestCandle.time as any, value: liveLatestCandle.close });
  }, [lineMode, liveLatestCandle]);

  // Toggle helper for indicators
  const toggleIndicator = (ind: string) => {
    setActiveIndicators((prev) => 
      prev.includes(ind) ? prev.filter((i) => i !== ind) : [...prev, ind]
    );
  };

  return (
    <div className="chart-workspace flex flex-col relative min-w-0">

      <div className="trade-chart-bar">
        <div className="flex flex-wrap items-center gap-2">
          {/* Timeframes */}
          <div className="flex gap-1.5 rounded bg-muted/80 p-0.5 text-xs">
            {([1, 5, 15, 60, 240, 1440] as const).map((mins) => {
              const label = mins === 1 ? "1m" : mins === 5 ? "5m" : mins === 15 ? "15m" : mins === 60 ? "1h" : mins === 240 ? "4h" : "1d";
              return (
                <button
                  key={mins} aria-pressed={resolution === mins}
                  onClick={() => setResolution(mins)}
                  className={`px-2 py-0.5 rounded transition-all font-semibold ${
                    resolution === mins
                      ? "bg-primary text-primary-foreground shadow"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="h-4 w-px bg-border/60 mx-1" />

          <div className="chart-variants">
            <button aria-label="Line chart" aria-pressed={lineMode} onClick={() => setLineMode(true)}><LineChart size={16}/></button>
            <button aria-label="Candlestick chart" aria-pressed={!lineMode} onClick={() => setLineMode(false)}><CandlestickChart size={16}/></button>
          </div>
          <button className="chart-tools-toggle" title="Chart tools" aria-label="Chart tools" aria-pressed={toolsOpen} onClick={() => setToolsOpen(value => !value)}><SlidersHorizontal size={15}/></button>
          {/* Indicators Button */}
          <div className="relative" hidden={!toolsOpen}>
            <button
              onClick={() => setShowIndicatorsMenu(!showIndicatorsMenu)}
              className={`flex items-center gap-1.5 px-3 py-1 rounded bg-muted/70 hover:bg-muted text-xs font-semibold border transition-all ${
                activeIndicators.length > 0
                  ? "border-primary/50 text-primary bg-primary/5"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              <span className="font-mono text-primary font-extrabold text-[13px]">fx</span>
              <span>Indicators</span>
            </button>

            {showIndicatorsMenu && (
              <>
                <div 
                  className="fixed inset-0 z-40" 
                  onClick={() => setShowIndicatorsMenu(false)} 
                />
                <div className="absolute left-0 mt-1.5 w-56 rounded-lg border border-border bg-[#191919] p-2 shadow-2xl z-50 animate-in fade-in slide-in-from-top-1 duration-150">
                  <p className="text-[10px] text-muted-foreground px-2 py-1 font-semibold uppercase tracking-wider">Technical Indicators</p>
                  <div className="h-px bg-border/40 my-1" />
                  <button
                    onClick={() => {
                      toggleIndicator("SMA");
                      setShowIndicatorsMenu(false);
                    }}
                    className={`flex items-center justify-between w-full text-left px-2 py-1.5 rounded text-xs transition-colors ${
                      activeIndicators.includes("SMA") ? "bg-primary/25 text-primary" : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                    }`}
                  >
                    <span>Simple Moving Average (9)</span>
                    {activeIndicators.includes("SMA") && <span className="text-[10px] bg-primary/20 px-1.5 py-0.5 rounded text-primary-foreground">Active</span>}
                  </button>
                  <button
                    onClick={() => {
                      toggleIndicator("EMA");
                      setShowIndicatorsMenu(false);
                    }}
                    className={`flex items-center justify-between w-full text-left px-2 py-1.5 rounded text-xs transition-colors ${
                      activeIndicators.includes("EMA") ? "bg-primary/25 text-primary" : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                    }`}
                  >
                    <span>Exponential Moving Average (21)</span>
                    {activeIndicators.includes("EMA") && <span className="text-[10px] bg-primary/20 px-1.5 py-0.5 rounded text-primary-foreground">Active</span>}
                  </button>
                  <button
                    onClick={() => {
                      toggleIndicator("BB");
                      setShowIndicatorsMenu(false);
                    }}
                    className={`flex items-center justify-between w-full text-left px-2 py-1.5 rounded text-xs transition-colors ${
                      activeIndicators.includes("BB") ? "bg-primary/25 text-primary" : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                    }`}
                  >
                    <span>Bollinger Bands (20, 2)</span>
                    {activeIndicators.includes("BB") && <span className="text-[10px] bg-primary/20 px-1.5 py-0.5 rounded text-primary-foreground">Active</span>}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>


      </div>

      {/* Main Layout: Drawing Sidebar + Chart Canvas */}
      <div className="flex rounded-lg overflow-hidden bg-[#191919] border border-border/40 relative">
        {historyState !== "ready" && <div className="chart-empty" key={historyState} role="status">
          <LineChart size={29} strokeWidth={1.3} />
          <strong>{historyState === "loading" ? "Loading price history" : "Price history unavailable"}</strong>
          <p>{historyState === "loading" ? `Loading ${symbol} candles.` : `No ${symbol} history is available for this interval.`}</p>
          {historyState === "unavailable" && <button onClick={() => setHistoryAttempt(attempt => attempt + 1)}>Retry history</button>}
        </div>}
        {/* Left Sidebar Drawing Toolbar */}
        <div style={{display: toolsOpen ? undefined : "none"}} className="flex flex-col items-center gap-4 py-4 w-11 border-r border-border/40 bg-[#202020] text-muted-foreground select-none z-10">
          <button
            onClick={() => setSelectedTool("crosshair")}
            className={`p-1.5 rounded transition-all ${
              selectedTool === "crosshair" ? "bg-primary/25 text-primary" : "hover:text-foreground hover:bg-muted/30"
            }`}
            title="Crosshair"
          >
            <Target className="h-4 w-4" />
          </button>
          <button
            onClick={() => setSelectedTool("trendline")}
            className={`p-1.5 rounded transition-all ${
              selectedTool === "trendline" ? "bg-primary/25 text-primary" : "hover:text-foreground hover:bg-muted/30"
            }`}
            title="Trend Line"
          >
            <TrendingUp className="h-4 w-4" />
          </button>
          <button
            onClick={() => setSelectedTool("brush")}
            className={`p-1.5 rounded transition-all ${
              selectedTool === "brush" ? "bg-primary/25 text-primary" : "hover:text-foreground hover:bg-muted/30"
            }`}
            title="Brush"
          >
            <Paintbrush className="h-4 w-4" />
          </button>
          <button
            onClick={() => setSelectedTool("text")}
            className={`p-1.5 rounded transition-all ${
              selectedTool === "text" ? "bg-primary/25 text-primary" : "hover:text-foreground hover:bg-muted/30"
            }`}
            title="Text Tool"
          >
            <Type className="h-4 w-4" />
          </button>
          <button
            onClick={() => setSelectedTool("ruler")}
            className={`p-1.5 rounded transition-all ${
              selectedTool === "ruler" ? "bg-primary/25 text-primary" : "hover:text-foreground hover:bg-muted/30"
            }`}
            title="Ruler / Measure"
          >
            <Ruler className="h-4 w-4" />
          </button>
          <button
            onClick={() => setSelectedTool("zoom")}
            className={`p-1.5 rounded transition-all ${
              selectedTool === "zoom" ? "bg-primary/25 text-primary" : "hover:text-foreground hover:bg-muted/30"
            }`}
            title="Zoom In"
          >
            <Search className="h-4 w-4" />
          </button>

          <div className="flex-1" />

          <button
            onClick={() => setIsLocked(!isLocked)}
            className={`p-1.5 rounded transition-all ${
              isLocked ? "text-neutral-800 hover:text-neutral-800" : "hover:text-foreground hover:bg-muted/30"
            }`}
            title={isLocked ? "Unlock Drawings" : "Lock Drawings"}
          >
            {isLocked ? <Lock className="h-4 w-4" /> : <Unlock className="h-4 w-4" />}
          </button>
          <button
            onClick={() => {
              setDrawings([]);
              setSelectedTool("crosshair");
            }}
            className="p-1.5 rounded text-muted-foreground hover:text-neutral-700 hover:bg-muted/30 transition-all"
            title="Clear Drawings"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>

        {/* Chart Column */}
        <div className="flex-1 flex flex-col relative overflow-hidden">
          {/* Overlay OHLVC Legend / Details (collapsible) */}
          {activeCandle && (
            <div className="absolute top-3 left-3 z-20 flex flex-col gap-0.5 bg-[#191919]/90 backdrop-blur-sm p-2 rounded-lg border border-border/20 font-mono text-[11px] select-none max-w-[calc(100%-24px)]">
              <div className="flex items-center gap-1.5 pointer-events-auto">
                <button
                  onClick={() => setShowDetails(!showDetails)}
                  className="p-0.5 rounded hover:bg-muted/80 text-muted-foreground hover:text-foreground transition-all"
                  title={showDetails ? "Collapse Legend" : "Expand Legend"}
                >
                  {showDetails ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                </button>
                <img src={MARKETS.find(market => market.key === marketKey)?.icon} className="h-3.5 w-3.5 rounded-full border border-border/40" alt={symbol} />
                <span className="font-bold text-foreground text-xs">{symbol}</span>
                <span className="text-[10px] text-muted-foreground bg-muted/60 px-1 rounded font-sans font-semibold">
                  {resolution === 60 ? "1H" : resolution === 240 ? "4H" : resolution === 1440 ? "1D" : `${resolution}m`}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                    lastTick?.direction === "up"
                      ? "bg-neutral-500/15 text-neutral-700"
                      : lastTick?.direction === "down"
                        ? "bg-neutral-500/15 text-neutral-700"
                        : "bg-muted/60 text-muted-foreground"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      lastTick ? "bg-current animate-pulse" : "bg-muted-foreground"
                    }`}
                  />
                  {source !== "Pyth Benchmarks" ? "Reference" : lastTick ? "Pyth tick" : "Historical"}
                </span>
              </div>
              
              {showDetails && (
                <>
                  <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 text-muted-foreground mt-1.5">
                    <span>O <span className={activeCandle.close >= activeCandle.open ? "text-neutral-700 font-semibold" : "text-neutral-700 font-semibold"}>{formatUsd(activeCandle.open)}</span></span>
                    <span>H <span className="text-foreground">{formatUsd(activeCandle.high)}</span></span>
                    <span>L <span className="text-foreground">{formatUsd(activeCandle.low)}</span></span>
                    <span>C <span className={activeCandle.close >= activeCandle.open ? "text-neutral-700 font-semibold" : "text-neutral-700 font-semibold"}>{formatUsd(activeCandle.close)}</span></span>
                    {(() => {
                      const diff = activeCandle.close - activeCandle.open;
                      const pct = activeCandle.open > 0 ? (diff / activeCandle.open) * 100 : 0;
                      return (
                        <span className="text-neutral-700 font-semibold">
                          {diff >= 0 ? "+" : ""}{diff.toFixed(2)} ({diff >= 0 ? "+" : ""}{pct.toFixed(2)}%)
                        </span>
                      );
                    })()}
                  </div>
                  <div hidden={source === "Pyth Benchmarks"} className="text-muted-foreground text-[10px] mt-0.5">
                    Vol <span className="text-[#ededed] font-semibold">{activeCandle.volume === null ? "—" : Math.round(activeCandle.volume).toLocaleString()}</span>
                  </div>
                </>
              )}
            </div>
          )}


          <div className="w-full relative flex-1">
            <div ref={mainContainerRef} className="w-full relative" />
            
            {/* Interactive Drawing Canvas Layer */}
            <canvas 
              ref={drawingCanvasRef} 
              className={`absolute inset-0 z-10 w-full h-full ${
                selectedTool === "crosshair" ? "pointer-events-none" : "pointer-events-auto cursor-crosshair"
              }`}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
            />
          </div>
          
          {/* Separator / RSI Label Indicator Overlay */}
          <div style={{display: toolsOpen ? undefined : "none"}} className="flex justify-between items-center bg-[#202020] border-y border-border/40 px-3 py-1 font-mono text-[9px] text-primary select-none">
            <span>RSI (14)</span>
            <span className="opacity-80">30 / 70 Boundaries</span>
          </div>

          {/* RSI Sub-Chart Container */}
          <div ref={rsiContainerRef} style={{display: toolsOpen ? undefined : "none"}} className="w-full" />
        </div>
      </div>
      <footer className="chart-feed">{historyState === "ready" ? source : "Market history"} · {symbol} · UTC{historyDelayed ? " · Updates delayed" : ""}</footer>
    </div>
  );
}
