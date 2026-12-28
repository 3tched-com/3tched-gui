import Accordion from './Accordion.svelte';
import Alert from './Alert.svelte';
import Avatar from './Avatar.svelte';
import Badge from './Badge.svelte';
import ButtonGroup from './ButtonGroup.svelte';
import Burst from './Burst.svelte';
import ReceiptCard from './ReceiptCard.svelte';
import SpeechBalloon from './SpeechBalloon.svelte';
import Button from './Button.svelte';
import Card from './Card.svelte';
import Carousel from './Carousel.svelte';
import Checkbox from './Checkbox.svelte';
import CompliancePage from './CompliancePage.svelte';
import ContainerNavigation from './ContainerNavigation.svelte';
import Collapsible from './Collapsible.svelte';
import Dialog from './Dialog.svelte';
import Drawer from './Drawer.svelte';
import DropdownMenu from './DropdownMenu.svelte';
import Grid from './Grid.svelte';
import Heading from './Heading.svelte';
import Image from './Image.svelte';
import Input from './Input.svelte';
import Link from './Link.svelte';
import Pagination from './Pagination.svelte';
import Popover from './Popover.svelte';
import Progress from './Progress.svelte';
import Radio from './Radio.svelte';
import Select from './Select.svelte';
import Separator from './Separator.svelte';
import Skeleton from './Skeleton.svelte';
import Slider from './Slider.svelte';
import Spinner from './Spinner.svelte';
import Stack from './Stack.svelte';
import Switch from './Switch.svelte';
import Table from './Table.svelte';
import Tabs from './Tabs.svelte';
import Textarea from './Textarea.svelte';
import Text from './Text.svelte';
import ToggleGroup from './ToggleGroup.svelte';
import Toggle from './Toggle.svelte';
import Tooltip from './Tooltip.svelte';
import applicationOverlay from '../../../svelte/catalog/applicationOverlay.svelte';
import catalogIndex from '../../../svelte/catalog/catalogIndex.svelte';
import container from '../../../svelte/catalog/container.svelte';
import dashboardBarChart from '../../../svelte/catalog/dashboardBarChart.svelte';
import dashboardCode from '../../../svelte/catalog/dashboardCode.svelte';
import dashboardDisclosure from '../../../svelte/catalog/dashboardDisclosure.svelte';
import dashboardEventLog from '../../../svelte/catalog/dashboardEventLog.svelte';
import dashboardFormPreview from '../../../svelte/catalog/dashboardFormPreview.svelte';
import dashboardKeyValues from '../../../svelte/catalog/dashboardKeyValues.svelte';
import dashboardMetric from '../../../svelte/catalog/dashboardMetric.svelte';
import dashboardPanel from '../../../svelte/catalog/dashboardPanel.svelte';
import dashboardProgress from '../../../svelte/catalog/dashboardProgress.svelte';
import dashboardStatus from '../../../svelte/catalog/dashboardStatus.svelte';
import dashboardTable from '../../../svelte/catalog/dashboardTable.svelte';
import dashboardTabs from '../../../svelte/catalog/dashboardTabs.svelte';
import dashboardTopology from '../../../svelte/catalog/dashboardTopology.svelte';
import dashboardTree from '../../../svelte/catalog/dashboardTree.svelte';
import kv from '../../../svelte/catalog/kv.svelte';
import notebookHeader from '../../../svelte/catalog/notebookHeader.svelte';
import notebookSourceList from '../../../svelte/catalog/notebookSourceList.svelte';
import notesPanel from '../../../svelte/catalog/notesPanel.svelte';
import pageHeader from '../../../svelte/catalog/pageHeader.svelte';
import row from '../../../svelte/catalog/row.svelte';
import schemaRenderer from '../../../svelte/catalog/schemaRenderer.svelte';
import splitPane from '../../../svelte/catalog/splitPane.svelte';
import stat from '../../../svelte/catalog/statCard.svelte';
import statusBanner from '../../../svelte/catalog/statusBanner.svelte';
import streamObject from '../../../svelte/catalog/streamObject.svelte';
import legacyBadge from '../../../svelte/catalog/legacyBadge.svelte';
import legacyCard from '../../../svelte/catalog/legacyCard.svelte';
import legacyCardEl from '../../../svelte/catalog/legacyCardEl.svelte';
import legacyGrid from '../../../svelte/catalog/legacyGrid.svelte';
import legacyHeading from '../../../svelte/catalog/legacyHeading.svelte';
import legacyStatCard from '../../../svelte/catalog/legacyStatCard.svelte';
import legacyText from '../../../svelte/catalog/legacyText.svelte';

/** Native implementations only. Canvas intersects these with the mounted catalog. */
export const comicComponents = {
  Burst, ReceiptCard, SpeechBalloon, CompliancePage, ContainerNavigation,
  Accordion, Alert, Avatar, Badge, ButtonGroup, Button, Card, Carousel, Checkbox,
  Collapsible, Dialog, Drawer, DropdownMenu, Grid, Heading, Image, Input, Link,
  Pagination, Popover, Progress, Radio, Select, Separator, Skeleton, Slider,
  Spinner, Stack, Switch, Table, Tabs, Textarea, Text, ToggleGroup, Toggle, Tooltip,
  applicationButton: Button, applicationInput: Input, applicationSelect: Select, applicationOverlay,
  catalogIndex, container, kv, notesPanel, pageHeader, row, schemaRenderer,
  splitPane, stat, statusBanner, streamObject, notebookHeader, notebookSourceList,
  dashboardBarChart, dashboardCode, dashboardDisclosure, dashboardEventLog,
  dashboardFormPreview, dashboardKeyValues, dashboardMetric, dashboardPanel,
  dashboardProgress, dashboardStatus, dashboardTable, dashboardTabs, dashboardTopology, dashboardTree,
  // Legacy operation-dashboard-ui-07 names used by saved reference specs.
  badge: legacyBadge, card: legacyCard, cardEl: legacyCardEl, grid: legacyGrid,
  heading: legacyHeading, statCard: legacyStatCard, text: legacyText
};
export type ImplementedComponent = keyof typeof comicComponents;
