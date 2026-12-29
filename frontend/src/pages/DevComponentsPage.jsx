import React, { useState } from "react";
import { BarChart3, Table2, Download, Plus, Compass, Layers } from "lucide-react";
import {
    Button,
    IconButton,
    SegmentedControl,
    Select,
    Chip,
    Badge,
    Card,
    CardHeader,
    CardBody,
    CardFooter,
    Tabs,
    Tooltip,
    Popover,
    Toast,
    Skeleton,
    EmptyState
} from "../components/ui";

function ShowcasePane({ dark = false }) {
    const [seg, setSeg] = useState("chart");
    const [tab, setTab] = useState("overview");

    return (
        <div className={`${dark ? "dark" : ""} flex-1`}>
            <div className="min-h-screen p-6 space-y-6 bg-[var(--bg)] text-[var(--text)]">
                <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
                    <div>
                        <h2 className="text-base font-semibold">{dark ? "Dark Theme" : "Light Theme"}</h2>
                        <p className="text-xs text-[var(--text-muted)]">Token-driven Sightloom primitives</p>
                    </div>
                    <Badge tone="accent">AA Verified</Badge>
                </div>

                <Card>
                    <CardHeader eyebrow="Buttons" title="Button & IconButton variants" subtitle="Sizes 28 / 32 / 36px" />
                    <CardBody className="space-y-3">
                        <div className="flex flex-wrap items-center gap-2">
                            <Button variant="primary" size="sm" icon={<Plus size={16} strokeWidth={1.5} />}>Primary sm</Button>
                            <Button variant="secondary" size="md">Secondary md</Button>
                            <Button variant="ghost" size="lg">Ghost lg</Button>
                            <Button variant="danger" size="md">Danger</Button>
                            <Button variant="primary" size="md" loading>Loading</Button>
                            <Button variant="secondary" size="md" disabled>Disabled</Button>
                        </div>
                        <div className="flex items-center gap-2">
                            <IconButton label="Download" size="sm"><Download size={16} strokeWidth={1.5} /></IconButton>
                            <IconButton label="Primary icon" variant="primary" size="md"><Plus size={16} strokeWidth={1.5} /></IconButton>
                            <IconButton label="Loading icon" loading size="md" />
                            <IconButton label="Disabled icon" disabled size="sm"><Download size={16} strokeWidth={1.5} /></IconButton>
                        </div>
                    </CardBody>
                </Card>

                <Card>
                    <CardHeader eyebrow="Controls" title="SegmentedControl, Select, Chips & Badges" />
                    <CardBody className="space-y-3">
                        <div className="flex flex-wrap items-center gap-3">
                            <SegmentedControl
                                value={seg}
                                onChange={setSeg}
                                options={[
                                    { value: "chart", label: "Chart", icon: <BarChart3 size={16} strokeWidth={1.5} /> },
                                    { value: "table", label: "Table", icon: <Table2 size={16} strokeWidth={1.5} /> }
                                ]}
                            />
                            <Select defaultValue="mean">
                                <option value="mean">Mean</option>
                                <option value="sum">Sum</option>
                                <option value="median">Median</option>
                            </Select>
                            <Tooltip content="Hover tooltip surface">
                                <Button variant="secondary" size="sm">Hover tooltip</Button>
                            </Tooltip>
                            <Popover trigger={<Button variant="secondary" size="sm">Open popover</Button>}>
                                {(close) => (
                                    <div className="w-48 space-y-2">
                                        <p className="text-[var(--text-muted)]">Popover content using raised surface.</p>
                                        <Button size="sm" variant="primary" onClick={close}>Done</Button>
                                    </div>
                                )}
                            </Popover>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <Chip active onRemove={() => {}}>Active filter</Chip>
                            <Chip>Neutral chip</Chip>
                            <Badge tone="success">No issues</Badge>
                            <Badge tone="warning">Needs review</Badge>
                            <Badge tone="danger">Critical</Badge>
                        </div>
                    </CardBody>
                </Card>

                <Card>
                    <CardHeader title="Tabs, Toast, Skeleton & EmptyState" />
                    <CardBody className="space-y-4">
                        <Tabs
                            activeId={tab}
                            onChange={setTab}
                            tabs={[
                                { id: "overview", label: "Overview", icon: <Compass size={16} strokeWidth={1.5} /> },
                                { id: "profile", label: "Data Profile", icon: <Layers size={16} strokeWidth={1.5} /> }
                            ]}
                        />
                        <Toast tone="success" message="Profile updated" onClose={() => {}} />
                        <div className="space-y-2">
                            <Skeleton className="h-4 w-2/3" />
                            <Skeleton className="h-4 w-1/2" />
                        </div>
                        <EmptyState
                            title="No rows match filters"
                            description="Clear or adjust active filters to inspect observations."
                            action={<Button size="sm" variant="secondary">Reset filters</Button>}
                        />
                    </CardBody>
                    <CardFooter>Card footer metadata</CardFooter>
                </Card>
            </div>
        </div>
    );
}

export default function DevComponentsPage() {
    return (
        <div className="flex flex-col lg:flex-row w-full min-h-screen overflow-y-auto">
            <ShowcasePane dark={false} />
            <ShowcasePane dark={true} />
        </div>
    );
}
