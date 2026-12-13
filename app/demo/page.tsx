import type { Metadata } from "next";
import { ParchiCockpit } from "@/components/parchi/ParchiCockpit";

export const metadata: Metadata = {
  title: "ParchiFlow — Demo & simulator",
};

export default function DemoPage() {
  return <ParchiCockpit />;
}
