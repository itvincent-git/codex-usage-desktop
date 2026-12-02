use std::{
    cell::{Cell, RefCell},
    ptr,
    time::Instant,
};

use objc2::{
    define_class, msg_send, rc::Retained, sel, AnyThread, DefinedClass, MainThreadMarker,
    MainThreadOnly,
};
use objc2_app_kit::{
    NSBackingStoreType, NSBezierPath, NSButton, NSCellImagePosition, NSColor, NSEvent, NSFont,
    NSGraphicsContext, NSImage, NSImageScaling, NSImageView, NSLineBreakMode, NSPanel,
    NSStatusWindowLevel, NSTextAlignment, NSTextField, NSView, NSWindowCollectionBehavior,
    NSWindowStyleMask, NSWorkspace,
};
use objc2_core_foundation::CFRetained;
use objc2_core_graphics::{CGContext, CGMutablePath, CGPath};
use objc2_foundation::{NSData, NSPoint, NSRect, NSString};
use objc2_quartz_core::{CAShapeLayer, CATransaction};
use serde::Deserialize;
use tauri::AppHandle;

use super::super::motion::{accent_opacity, card_opacity, Segment, Spring, Surface};
use super::geometry::{center, contains, inset, rect, right, top, Edge, Layout};

const CARD_PADDING: f64 = 14.0;
const QUOTA_HEIGHT: f64 = 68.0;
const ACTION_HEIGHT: f64 = 30.0;

#[derive(Default, Deserialize, PartialEq)]
pub(super) struct PopoverData {
    account: Option<String>,
    membership: Option<String>,
    workspace: Option<String>,
    quotas: Vec<Quota>,
    tokens: Option<Tokens>,
    cost: Option<String>,
    labels: Labels,
}

#[derive(Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct Quota {
    kind: String,
    label: String,
    remaining_percent: Option<f64>,
    used_text: String,
    reset_text: String,
}

#[derive(Deserialize, PartialEq)]
struct Tokens {
    value: String,
    exact: String,
}

#[derive(Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
struct Labels {
    remaining: String,
    today: String,
    cost: String,
    show_main: String,
    quit: String,
}

impl Default for Labels {
    fn default() -> Self {
        Self {
            remaining: String::new(),
            today: String::new(),
            cost: String::new(),
            show_main: "Show Main Window".into(),
            quit: "Quit".into(),
        }
    }
}

impl PopoverData {
    fn header_height(&self) -> f64 {
        if self.account.is_some() && self.workspace.is_some() {
            54.0
        } else {
            44.0
        }
    }

    fn usage_height(&self) -> f64 {
        if self
            .tokens
            .as_ref()
            .is_some_and(|tokens| tokens.exact != tokens.value)
        {
            84.0
        } else {
            69.0
        }
    }
}

pub(super) fn card_height(data: &PopoverData) -> f64 {
    12.0 + data.header_height()
        + QUOTA_HEIGHT * data.quotas.len() as f64
        + if data.tokens.is_some() || data.cost.is_some() {
            data.usage_height()
        } else {
            0.0
        }
        + 2.0 * ACTION_HEIGHT
        + 10.0
}

define_class!(
    #[unsafe(super(NSPanel))]
    #[thread_kind = MainThreadOnly]
    #[ivars = u32]
    struct EdgePanel;

    impl EdgePanel {
        #[unsafe(method(canBecomeKeyWindow))]
        fn can_become_key(&self) -> bool {
            false
        }

        #[unsafe(method(canBecomeMainWindow))]
        fn can_become_main(&self) -> bool {
            false
        }

        #[unsafe(method(sendEvent:))]
        fn send_event(&self, event: &NSEvent) {
            if super::panel_event(*self.ivars(), event) {
                return;
            }
            // Forward events that were not part of our drag to AppKit.
            unsafe { msg_send![super(self), sendEvent: event] }
        }
    }
);

#[derive(Default)]
struct Drawing {
    shapes: Vec<(NSRect, f64, Retained<NSColor>)>,
    labels: Vec<Retained<NSTextField>>,
}

struct ViewState {
    outline: RefCell<Outline>,
    app: AppHandle,
}

struct Outline {
    frame: NSRect,
    edge: Edge,
    mark: NSPoint,
    amount: f64,
    path: CFRetained<CGMutablePath>,
}

impl Outline {
    fn new(frame: NSRect, edge: Edge, mark: NSPoint, amount: f64) -> Self {
        let surface = Surface::new(frame, edge, amount);
        let path = CGMutablePath::new();
        // A null transform leaves the coordinates in the view's space.
        unsafe {
            CGMutablePath::move_to_point(
                Some(&path),
                ptr::null(),
                surface.start.x,
                surface.start.y,
            );
            for segment in surface.segments {
                match segment {
                    Segment::Line(p) => {
                        CGMutablePath::add_line_to_point(Some(&path), ptr::null(), p.x, p.y);
                    }
                    Segment::Curve { end, first, second } => CGMutablePath::add_curve_to_point(
                        Some(&path),
                        ptr::null(),
                        first.x,
                        first.y,
                        second.x,
                        second.y,
                        end.x,
                        end.y,
                    ),
                }
            }
            CGMutablePath::close_subpath(Some(&path));
        }
        Self {
            frame,
            edge,
            mark,
            amount,
            path,
        }
    }

    fn contains(&self, point: NSPoint) -> bool {
        contains(self.frame, point)
            && unsafe { CGPath::contains_point(Some(&self.path), ptr::null(), point, false) }
    }
}

define_class!(
    #[unsafe(super(NSView))]
    #[thread_kind = MainThreadOnly]
    #[ivars = ViewState]
    struct EdgeView;

    impl EdgeView {
        #[unsafe(method(drawRect:))]
        fn draw(&self, _dirty: NSRect) {
            let outline = self.ivars().outline.borrow();
            let Some(context) = NSGraphicsContext::currentContext() else { return };
            let context = context.CGContext();
            NSColor::windowBackgroundColor().colorWithAlphaComponent(0.90).setFill();
            CGContext::add_path(Some(&context), Some(&outline.path));
            CGContext::fill_path(Some(&context));
            NSColor::quaternaryLabelColor().setStroke();
            CGContext::set_line_width(Some(&context), 1.0);
            CGContext::add_path(Some(&context), Some(&outline.path));
            CGContext::stroke_path(Some(&context));
            let alpha = accent_opacity(outline.amount);
            let accent = NSColor::colorWithSRGBRed_green_blue_alpha(0.39, 0.40, 0.95, alpha);
            let point = outline.mark;
            let (width, height) = if outline.edge.vertical() { (3.0, 22.0) } else { (22.0, 3.0) };
            fill(
                rect(point.x - width / 2.0, point.y - height / 2.0, width, height),
                1.5,
                &accent,
            );
        }

        #[unsafe(method_id(hitTest:))]
        fn hit_test(&self, point: NSPoint) -> Option<Retained<NSView>> {
            if !self.ivars().outline.borrow().contains(point) {
                None
            } else {
                unsafe { msg_send![super(self), hitTest: point] }
            }
        }

        #[unsafe(method(showMain:))]
        fn show_main(&self, _sender: &NSButton) {
            super::show_main(&self.ivars().app);
        }

        #[unsafe(method(quit:))]
        fn quit(&self, _sender: &NSButton) {
            self.ivars().app.exit(0);
        }
    }
);

define_class!(
    #[unsafe(super(NSView))]
    #[thread_kind = MainThreadOnly]
    #[ivars = RefCell<Drawing>]
    struct EdgeCard;

    impl EdgeCard {
        #[unsafe(method(drawRect:))]
        fn draw(&self, _dirty: NSRect) {
            for (frame, radius, color) in &self.ivars().borrow().shapes {
                fill(*frame, *radius, color);
            }
        }

        #[unsafe(method_id(hitTest:))]
        fn hit_test(&self, point: NSPoint) -> Option<Retained<NSView>> {
            if self.alphaValue() < 0.65 {
                None
            } else {
                unsafe { msg_send![super(self), hitTest: point] }
            }
        }
    }
);

define_class!(
    #[unsafe(super(NSButton))]
    #[thread_kind = MainThreadOnly]
    #[ivars = Cell<bool>]
    struct EdgeButton;

    impl EdgeButton {
        #[unsafe(method(acceptsFirstMouse:))]
        fn accepts_first_mouse(&self, _event: Option<&NSEvent>) -> bool {
            true
        }

        #[unsafe(method(drawRect:))]
        fn draw(&self, dirty: NSRect) {
            if self.isEnabled() && (self.ivars().get() || self.isHighlighted()) {
                let alpha = if self.isHighlighted() { 0.20 } else { 0.11 };
                fill(
                    inset(self.bounds(), 1.0),
                    6.0,
                    &NSColor::labelColor().colorWithAlphaComponent(alpha),
                );
            }
            unsafe { msg_send![super(self), drawRect: dirty] }
        }
    }
);

impl EdgeButton {
    fn set_hovered(&self, hovered: bool) {
        if self.ivars().replace(hovered) != hovered {
            let view: &NSView = self;
            view.setNeedsDisplay(true);
        }
    }
}

fn fill(frame: NSRect, radius: f64, color: &NSColor) {
    color.setFill();
    NSBezierPath::bezierPathWithRoundedRect_xRadius_yRadius(frame, radius, radius).fill();
}

struct Card<'a> {
    view: &'a NSView,
    drawing: &'a mut Drawing,
    x: f64,
    width: f64,
    y: f64,
}

impl Card<'_> {
    fn row(&mut self, height: f64) -> NSRect {
        self.y -= height;
        rect(self.x, self.y, self.width, height)
    }

    fn shape(&mut self, frame: NSRect, radius: f64, color: Retained<NSColor>) {
        self.drawing.shapes.push((frame, radius, color));
    }

    fn divider(&mut self) {
        self.shape(
            rect(self.x, self.y, self.width, 1.0),
            0.0,
            NSColor::separatorColor(),
        );
    }

    fn label(
        &mut self,
        text: &str,
        frame: NSRect,
        font: &NSFont,
        color: &NSColor,
        alignment: NSTextAlignment,
    ) -> Retained<NSTextField> {
        let text = NSString::from_str(text);
        let field = NSTextField::labelWithString(&text, self.view.mtm());
        field.setFrame(frame);
        field.setFont(Some(font));
        field.setTextColor(Some(color));
        field.setLineBreakMode(NSLineBreakMode::ByTruncatingTail);
        field.setAlignment(alignment);
        if field.intrinsicContentSize().width > frame.size.width {
            field.setToolTip(Some(&text));
        }
        self.view.addSubview(&field);
        self.drawing.labels.push(field.clone());
        field
    }

    fn metric(&mut self, caption: &str, value: &str, exact: Option<&str>, frame: NSRect) {
        let NSRect { origin, size } = frame;
        let detail_font = NSFont::systemFontOfSize(11.0);
        let secondary = NSColor::secondaryLabelColor();
        self.label(
            caption,
            rect(origin.x, top(frame) - 15.0, size.width, 15.0),
            &detail_font,
            &secondary,
            NSTextAlignment::Left,
        );
        self.label(
            value,
            rect(origin.x, top(frame) - 38.0, size.width, 23.0),
            &NSFont::monospacedDigitSystemFontOfSize_weight(19.0, 0.3),
            &NSColor::labelColor(),
            NSTextAlignment::Left,
        );
        if let Some(exact) = exact.filter(|exact| *exact != value) {
            self.label(
                exact,
                rect(origin.x, top(frame) - 53.0, size.width, 15.0),
                &detail_font,
                &secondary,
                NSTextAlignment::Left,
            );
        }
    }
}

fn make_button(
    card: &EdgeCard,
    view: &EdgeView,
    action: objc2::runtime::Sel,
    symbol: &str,
) -> Retained<EdgeButton> {
    let button: Retained<EdgeButton> = unsafe {
        msg_send![super(EdgeButton::alloc(view.mtm()).set_ivars(Cell::new(false))), initWithFrame: NSRect::ZERO]
    };
    button.setBordered(false);
    button.setAlignment(NSTextAlignment::Left);
    button.setFont(Some(&NSFont::systemFontOfSize(13.0)));
    if objc2::available!(macos = 11.0) {
        let image = NSImage::imageWithSystemSymbolName_accessibilityDescription(
            &NSString::from_str(symbol),
            None,
        );
        button.setImage(image.as_deref());
        button.setImagePosition(NSCellImagePosition::ImageLeft);
    }
    // The content view owns this button and outlives its weak target.
    unsafe {
        button.setTarget(Some(view));
        button.setAction(Some(action));
    }
    card.addSubview(&button);
    button
}

struct Controls {
    icon: Retained<NSImageView>,
    show_main: Retained<EdgeButton>,
    quit: Retained<EdgeButton>,
}

impl Controls {
    fn new(card: &EdgeCard, view: &EdgeView) -> Self {
        let icon = NSImageView::initWithFrame(NSImageView::alloc(view.mtm()), NSRect::ZERO);
        let image = NSImage::initWithData(
            NSImage::alloc(),
            &NSData::with_bytes(include_bytes!("../../icons/icon.png")),
        );
        icon.setImage(image.as_deref());
        icon.setImageScaling(NSImageScaling::ScaleProportionallyUpOrDown);
        card.addSubview(&icon);
        Self {
            icon,
            show_main: make_button(card, view, sel!(showMain:), "macwindow"),
            quit: make_button(card, view, sel!(quit:), "power"),
        }
    }

    fn render(&self, view: &EdgeCard, data: &PopoverData) {
        let mut drawing = view.ivars().borrow_mut();
        for label in drawing.labels.drain(..) {
            label.removeFromSuperview();
        }
        drawing.shapes.clear();
        let frame = view.bounds();
        self.render_card(
            Card {
                view,
                drawing: &mut drawing,
                x: CARD_PADDING,
                width: (frame.size.width - 2.0 * CARD_PADDING).max(0.0),
                y: top(frame) - 12.0,
            },
            data,
        );
        drop(drawing);
        view.setNeedsDisplay(true);
    }

    fn render_card(&self, mut card: Card<'_>, data: &PopoverData) {
        let primary = NSColor::labelColor();
        let secondary = NSColor::secondaryLabelColor();
        let title_font = NSFont::systemFontOfSize_weight(14.0, 0.3);
        let section_font = NSFont::systemFontOfSize_weight(13.0, 0.3);
        let detail_font = NSFont::systemFontOfSize(11.0);
        let value_font = NSFont::monospacedDigitSystemFontOfSize_weight(18.0, 0.3);
        let purple = NSColor::colorWithSRGBRed_green_blue_alpha(0.60, 0.44, 0.96, 1.0);
        let green = NSColor::colorWithSRGBRed_green_blue_alpha(0.21, 0.72, 0.51, 1.0);

        let header = card.row(data.header_height());
        self.icon
            .setFrame(rect(card.x, top(header) - 34.0, 32.0, 32.0));
        let identity_x = card.x + 40.0;
        let mut identity_right = right(header);
        if let Some(membership) = data.membership.as_deref().filter(|text| !text.is_empty()) {
            let max_width = 76.0;
            let y = top(header) - 25.0;
            let field = card.label(
                membership,
                rect(right(header) - max_width, y + 2.0, max_width, 15.0),
                &detail_font,
                &primary,
                NSTextAlignment::Center,
            );
            let width = (field.intrinsicContentSize().width + 14.0).min(max_width);
            let badge = rect(right(header) - width, y, width, 19.0);
            field.setFrame(inset(badge, 2.0));
            card.shape(badge, 9.5, purple.colorWithAlphaComponent(0.18));
            identity_right = badge.origin.x - 6.0;
        }
        let identity_width = (identity_right - identity_x).max(0.0);
        card.label(
            "Codex Usage",
            rect(identity_x, top(header) - 18.0, identity_width, 18.0),
            &title_font,
            &primary,
            NSTextAlignment::Left,
        );
        for (index, text) in [data.account.as_deref(), data.workspace.as_deref()]
            .into_iter()
            .flatten()
            .enumerate()
        {
            card.label(
                text,
                rect(
                    identity_x,
                    top(header) - 33.0 - 14.0 * index as f64,
                    identity_width,
                    14.0,
                ),
                &detail_font,
                &secondary,
                NSTextAlignment::Left,
            );
        }
        for quota in &data.quotas {
            card.divider();
            let row = card.row(QUOTA_HEIGHT);
            let y = top(row);
            let color = if quota.kind == "5h" { &green } else { &purple };
            let label_x = card.x + 12.0;
            let remaining_width = 63.0;
            let remaining_x = right(row) - remaining_width;
            let value_width = 60.0;
            let gap = 3.0;
            let value_x = remaining_x - gap - value_width;
            card.shape(rect(card.x, y - 22.0, 6.0, 6.0), 3.0, color.clone());
            card.label(
                &quota.label,
                rect(label_x, y - 27.0, (value_x - gap - label_x).max(0.0), 18.0),
                &section_font,
                &primary,
                NSTextAlignment::Left,
            );
            let remaining = quota
                .remaining_percent
                .map(|percent| percent.clamp(0.0, 100.0));
            let value =
                remaining.map_or_else(|| "—".into(), |percent| format!("{:.0}%", percent.round()));
            card.label(
                &value,
                rect(value_x, y - 29.0, value_width, 23.0),
                &value_font,
                &primary,
                NSTextAlignment::Right,
            );
            card.label(
                &data.labels.remaining,
                rect(remaining_x, y - 26.0, remaining_width, 15.0),
                &detail_font,
                &secondary,
                NSTextAlignment::Right,
            );
            card.shape(
                rect(card.x, y - 40.0, card.width, 5.0),
                2.5,
                NSColor::quaternaryLabelColor(),
            );
            if let Some(percent) = remaining.filter(|percent| *percent > 0.0) {
                card.shape(
                    rect(card.x, y - 40.0, card.width * percent / 100.0, 5.0),
                    2.5,
                    color.clone(),
                );
            }
            let used_width = card.width * 0.31;
            card.label(
                &quota.used_text,
                rect(card.x, y - 59.0, used_width, 15.0),
                &detail_font,
                &secondary,
                NSTextAlignment::Left,
            );
            card.label(
                &quota.reset_text,
                rect(card.x + used_width, y - 59.0, card.width - used_width, 15.0),
                &detail_font,
                &secondary,
                NSTextAlignment::Right,
            );
        }

        if data.tokens.is_some() || data.cost.is_some() {
            card.divider();
            let row = card.row(data.usage_height());
            card.label(
                &data.labels.today,
                rect(card.x, top(row) - 25.0, card.width, 17.0),
                &section_font,
                &primary,
                NSTextAlignment::Left,
            );
            let metric_top = top(row) - 25.0;
            let split = data.tokens.is_some() && data.cost.is_some();
            let metric_width = if split {
                (card.width / 2.0 - 12.0).max(0.0)
            } else {
                card.width
            };
            if let Some(tokens) = &data.tokens {
                card.metric(
                    "Tokens",
                    &tokens.value,
                    Some(&tokens.exact),
                    rect(
                        card.x,
                        row.origin.y,
                        metric_width,
                        metric_top - row.origin.y,
                    ),
                );
            }
            if let Some(cost) = &data.cost {
                let x = if split {
                    right(row) - metric_width
                } else {
                    card.x
                };
                if split {
                    card.shape(
                        rect(
                            card.x + card.width / 2.0,
                            row.origin.y + 8.0,
                            1.0,
                            metric_top - row.origin.y - 8.0,
                        ),
                        0.0,
                        NSColor::separatorColor(),
                    );
                }
                card.metric(
                    &data.labels.cost,
                    cost,
                    None,
                    rect(x, row.origin.y, metric_width, metric_top - row.origin.y),
                );
            }
        }

        card.divider();
        card.y -= 4.0;
        for (button, title) in [
            (&self.show_main, &data.labels.show_main),
            (&self.quit, &data.labels.quit),
        ] {
            button.setFrame(card.row(ACTION_HEIGHT));
            button.setTitle(&NSString::from_str(title));
        }
    }
}

pub(super) struct Panel {
    native: Retained<EdgePanel>,
    view: Retained<EdgeView>,
    card: Retained<EdgeCard>,
    card_mask: Retained<CAShapeLayer>,
    controls: Controls,
    pub(super) layout: Layout,
    spring: Spring,
    motion: Option<(Instant, bool)>,
}

pub(super) fn reduce_motion() -> bool {
    NSWorkspace::sharedWorkspace().accessibilityDisplayShouldReduceMotion()
}

impl Panel {
    pub(super) fn new(mtm: MainThreadMarker, app: AppHandle, display: u32, layout: Layout) -> Self {
        // Initialize the nonactivating style at creation so WindowServer never activates the app on click.
        let native: Retained<EdgePanel> = unsafe {
            msg_send![
                super(EdgePanel::alloc(mtm).set_ivars(display)),
                initWithContentRect: layout.frame,
                styleMask: NSWindowStyleMask::Borderless | NSWindowStyleMask::NonactivatingPanel,
                backing: NSBackingStoreType::Buffered,
                defer: false
            ]
        };
        let view: Retained<EdgeView> = unsafe {
            msg_send![
                super(EdgeView::alloc(mtm).set_ivars(ViewState {
                    outline: RefCell::new(Outline::new(
                        NSRect::new(NSPoint::ZERO, layout.capsule.size),
                        layout.edge,
                        center(NSRect::new(NSPoint::ZERO, layout.capsule.size)),
                        0.0,
                    )),
                    app
                })),
                initWithFrame: NSRect::new(NSPoint::ZERO, layout.frame.size)
            ]
        };
        let card: Retained<EdgeCard> = unsafe {
            msg_send![
                super(EdgeCard::alloc(mtm).set_ivars(RefCell::default())),
                initWithFrame: NSRect::ZERO
            ]
        };
        view.setWantsLayer(true);
        card.setWantsLayer(true);
        view.addSubview(&card);
        let card_mask = CAShapeLayer::layer();
        // The dedicated mask is not attached to another layer tree.
        unsafe {
            card.layer()
                .expect("layer-backed edge content")
                .setMask(Some(&card_mask))
        };
        native.setBackgroundColor(Some(&NSColor::clearColor()));
        native.setOpaque(false);
        native.setHasShadow(false);
        native.setHidesOnDeactivate(false);
        native.setAcceptsMouseMovedEvents(true);
        native.setExcludedFromWindowsMenu(true);
        native.setBecomesKeyOnlyIfNeeded(true);
        native.setMovable(false);
        native.setLevel(NSStatusWindowLevel);
        native.setCollectionBehavior(
            NSWindowCollectionBehavior::CanJoinAllSpaces
                | NSWindowCollectionBehavior::Stationary
                | NSWindowCollectionBehavior::FullScreenAuxiliary,
        );
        // Rust owns the panel through a retained reference until it calls close.
        unsafe { native.setReleasedWhenClosed(false) };
        native.setIgnoresMouseEvents(true);
        native.setContentView(Some(&view));
        let controls = Controls::new(&card, &view);
        let panel = Self {
            native,
            view,
            card,
            card_mask,
            controls,
            layout,
            spring: Spring::default(),
            motion: None,
        };
        panel.present();
        panel.native.orderFrontRegardless();
        panel
    }

    pub(super) fn render(&mut self, layout: Layout, data: &PopoverData) {
        self.motion = None;
        self.spring = Spring::at_rest(layout.card.is_some());
        self.render_data(layout, data);
    }

    pub(super) fn render_data(&mut self, layout: Layout, data: &PopoverData) {
        self.set_layout(layout);
        if let Some(card) = layout.card {
            self.card.setFrameSize(card.size);
            self.controls.render(&self.card, data);
        }
        self.present();
    }

    fn set_layout(&mut self, layout: Layout) {
        if self.layout.frame != layout.frame {
            self.native.setFrame_display(layout.frame, false);
        }
        self.native.setHasShadow(layout.card.is_some());
        self.layout = layout;
    }

    pub(super) fn transition(&mut self, layout: Layout, data: &PopoverData, now: Instant) {
        if reduce_motion() {
            self.render(layout, data);
            return;
        }
        let opening = layout.card.is_some();
        if opening {
            self.render_data(layout, data);
        }
        self.motion = Some((now, opening));
        self.advance(now);
    }

    pub(super) fn advance(&mut self, now: Instant) {
        let Some((last_frame, opening)) = self.motion else {
            return;
        };
        let seconds = now.saturating_duration_since(last_frame).as_secs_f64();
        let finished = self.spring.advance(seconds, opening);
        self.motion = (!finished).then_some((now, opening));
        if finished && !opening {
            self.set_layout(self.layout.collapsed());
        }
        self.present();
        if finished && opening {
            self.native.invalidateShadow();
        }
    }

    pub(super) fn is_animating(&self) -> bool {
        self.motion.is_some()
    }

    fn present(&self) {
        let amount = self.spring.position.clamp(0.0, 1.1);
        let mut frame = self.layout.animated_outline(amount);
        frame.origin = self.window_point(frame.origin);
        let mark = self.window_point(center(self.layout.capsule));
        let outline = Outline::new(frame, self.layout.edge, mark, amount);
        CATransaction::begin();
        CATransaction::setDisableActions(true);
        if let Some(card) = self.layout.card {
            let t = amount.min(1.0);
            let position = self.layout.card_toward_edge(card, 14.0 * (1.0 - t).powi(2));
            let origin = self.window_point(position.origin);
            self.card.setFrameOrigin(origin);
            self.card.setAlphaValue(card_opacity(t));
            // The path is in window coordinates, so offset the mask by the content origin.
            let bounds = self.view.bounds();
            self.card_mask.setFrame(rect(
                -origin.x,
                -origin.y,
                bounds.size.width,
                bounds.size.height,
            ));
            self.card_mask.setPath(Some(&outline.path));
        }
        self.card.setHidden(self.layout.card.is_none());
        *self.view.ivars().outline.borrow_mut() = outline;
        self.view.setNeedsDisplay(true);
        CATransaction::commit();
    }

    fn window_point(&self, point: NSPoint) -> NSPoint {
        NSPoint::new(
            point.x - self.layout.frame.origin.x,
            point.y - self.layout.frame.origin.y,
        )
    }

    pub(super) fn on_capsule(&self, point: NSPoint) -> bool {
        contains(self.layout.capsule, point) && self.on_surface(point)
    }

    pub(super) fn on_surface(&self, point: NSPoint) -> bool {
        self.view
            .ivars()
            .outline
            .borrow()
            .contains(self.window_point(point))
    }

    pub(super) fn update_mouse(&self, point: NSPoint, dragging: bool) {
        let ignore = !dragging && !self.on_surface(point);
        if self.native.ignoresMouseEvents() != ignore {
            self.native.setIgnoresMouseEvents(ignore);
        }
        let hit = if !ignore && !dragging && !self.card.isHidden() {
            self.view.hitTest(self.window_point(point))
        } else {
            None
        };
        for button in [&self.controls.show_main, &self.controls.quit] {
            let button_view: &NSView = button;
            let hovered = hit
                .as_deref()
                .is_some_and(|view| ptr::eq(view, button_view));
            button.set_hovered(hovered);
        }
    }

    #[cfg(feature = "e2e")]
    pub(super) fn show_main_button(&self) -> Option<Retained<NSButton>> {
        let button = &self.controls.show_main;
        let point = center(button.frame());
        let origin = self.card.frame().origin;
        let hit = self
            .view
            .hitTest(NSPoint::new(point.x + origin.x, point.y + origin.y))?;
        let button_view: &NSView = button;
        std::ptr::eq(&*hit, button_view).then(|| button.clone().into_super())
    }

    #[cfg(feature = "e2e")]
    pub(super) fn inspection(&self) -> serde_json::Value {
        let frame = self.native.frame();
        let drawing = self.card.ivars().borrow();
        let global = |mut rect: NSRect| {
            rect.origin.x += frame.origin.x;
            rect.origin.y += frame.origin.y;
            super::rect_values(rect)
        };
        let has_card = !self.card.isHidden();
        let actions: Vec<_> = [&self.controls.show_main, &self.controls.quit]
            .into_iter()
            .filter(|_| has_card)
            .map(|button| {
                let mut frame = button.frame();
                let origin = self.card.frame().origin;
                frame.origin.x += origin.x;
                frame.origin.y += origin.y;
                serde_json::json!({
                    "title": button.title().to_string(),
                    "frame": global(frame),
                    "hovered": button.ivars().get(),
                })
            })
            .collect();
        serde_json::json!({
            "frame": super::rect_values(frame),
            "capsule": super::rect_values(self.layout.capsule),
            "card": self.layout.card.map(super::rect_values),
            "outline": global(self.view.ivars().outline.borrow().frame),
            "drawnCard": has_card.then(|| global(self.card.frame())),
            "cardOpacity": if has_card { self.card.alphaValue() } else { 0.0 },
            "animating": self.is_animating(),
            "reduceMotion": reduce_motion(),
            "visible": self.native.isVisible(),
            "onActiveSpace": self.native.isOnActiveSpace(),
            "canBecomeKey": self.native.canBecomeKeyWindow(),
            "key": self.native.isKeyWindow(),
            "opaque": self.native.isOpaque(),
            "ignoresMouse": self.native.ignoresMouseEvents(),
            "actions": actions,
            "labels": drawing.labels.iter().filter(|_| has_card).map(|label| label.stringValue().to_string()).collect::<Vec<_>>(),
            "truncatedLabels": drawing.labels.iter()
                .filter(|label| has_card && label.intrinsicContentSize().width > label.frame().size.width)
                .map(|label| label.stringValue().to_string())
                .collect::<Vec<_>>(),
        })
    }
}

impl Drop for Panel {
    fn drop(&mut self) {
        self.native.orderOut(None);
        self.native.close();
    }
}
