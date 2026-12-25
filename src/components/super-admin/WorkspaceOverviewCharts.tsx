"use client";

import React from "react";
import {
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export function KpiSparkline({
  series,
  color,
}: {
  series: number[];
  color: string;
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={series.map((v, i) => ({ i, v }))}>
        <Line
          type="monotone"
          dataKey="v"
          stroke={color}
          strokeWidth={2}
          dot={false}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function StatusBreakdownChart({
  donutData,
}: {
  donutData: Array<{ key: string; name: string; value: number; color: string }>;
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <PieChart>
        <Pie
          data={donutData}
          dataKey="value"
          nameKey="name"
          cx="50%"
          cy="50%"
          innerRadius={52}
          outerRadius={76}
          paddingAngle={3}
          stroke="none"
        >
          {donutData.map((entry) => (
            <Cell key={entry.key} fill={entry.color} />
          ))}
        </Pie>
        <Tooltip />
      </PieChart>
    </ResponsiveContainer>
  );
}

export function PerformanceLineChart({
  performanceSeries,
}: {
  performanceSeries: Array<{
    label: string;
    bookings: number;
    purchased: number;
    noPurchase: number;
  }>;
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={performanceSeries}>
        <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#EAECF0" />
        <XAxis
          dataKey="label"
          tick={{ fill: "#9CA3AF", fontSize: 11 }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis
          allowDecimals={false}
          tick={{ fill: "#9CA3AF", fontSize: 11 }}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip />
        <Line
          type="monotone"
          dataKey="bookings"
          stroke="#6E56CF"
          strokeWidth={2}
          dot={false}
        />
        <Line
          type="monotone"
          dataKey="purchased"
          stroke="#2E9E76"
          strokeWidth={2}
          dot={false}
        />
        <Line
          type="monotone"
          dataKey="noPurchase"
          stroke="#E7A3D3"
          strokeWidth={2}
          dot={false}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
