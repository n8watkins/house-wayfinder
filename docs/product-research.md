# House Wayfinder · Product direction and competitive research

December 28, 2026 | [Companion Google Doc with 29 images](https://docs.google.com/document/d/1sQVdvGKrB6VDOSygko-cWFSvKYclWRwiKi40SUB_6ls/edit) (access required) | [Current product](../README.md) | [Comparison](#who-maps-how-a-house-works)

**Start with a practical question. Can someone who has never entered this home find the correct water shutoff without calling the owner?** Keep the [existing two-minute goal](../AGENTS.md). Test one minute as a stretch target. Everything beyond the current photo guide below is exploratory.

## What the home should remember

- **Where is it?** Start with an exterior picture or sketch, then a floor, room, equipment pin and close-up. Keep the front-door photo route usable without a floor plan.
- **What does it do?** Link a faucet to the valve that controls it, a water heater to fixtures it serves, or an outlet to a breaker. Keep electrical, water, drainage, gas, HVAC, structural, network and irrigation layers separate. A known connection does not establish the route through a wall.
- **What fits?** Photograph a box once, verify its model and assign it to twelve sprinkler heads. Record the zone valves independently. Later, check the original and compatible alternatives against specifications and availability. Retain the label, manual, receipt, warranty conditions and service history.
- **What changed?** Choose a place, add an updated photo, preview its position and approve. Preserve the old picture and date. Distinguish replacing a pin photo, changing a surface texture and rebuilding geometry from multiple views. Keep proposed remodels separate from installed work.

## Three ways to build the record

1. **Existing house.** Add a few photos and directions for the panel, shutoffs, heater and filters. Invite a first-time visitor with an expiring link. A complete scan can wait.
2. **New build.** Capture each wall before insulation and again at completion. Invite trades to confirm visible connections and installed products. Attach drawings and construction changes, mark discrepancies and hand over an export at closing.
3. **Resale and maintenance.** Let the seller review records, answer questions and transfer only approved property information. Revoke previous access, preserve permitted history and let contractors propose updates after repairs. Give a guest only the route they need.

## Voice, text and safety

A caller asks “Where is the irrigation shutoff?” Give the next landmark aloud, offer the matching photo and wait for confirmation before continuing. A homeowner asking about a wall should see dated evidence and gaps. Never infer that an area is safe to drill from missing records. Keep spoken narration optional.

Use AI to extract draft records from labels, invoices and plan sets, surface maintenance tasks, identify compatible parts and prepare a project brief. Require review of uncertain matches. Scope retrieval to the caller’s authorized view. Keep entry codes out of records, strip photo metadata and preserve offline text directions. Do not expose sensitive plans to retailers.

## Open tools and redesign products

- **Exterior.** Use the property location to query open footprints and height data through [Levanta](https://github.com/EazyHood/levanta). Try [OSM Simple 3D Editor](https://github.com/FelisPimeja/osm-simple3d-editor) for editable roofs. Label inferred dimensions. Do not trace [Google Maps imagery](https://cloud.google.com/maps-platform/terms). One overhead image cannot establish interior rooms.
- **Interior.** Compare overlapping photos in [COLMAP](https://github.com/colmap/colmap), depth capture in [RTAB-Map](https://github.com/introlab/rtabmap), Apple’s [RoomPlan](https://developer.apple.com/augmented-reality/roomplan/) on supported devices and builder IFC imports via [web-ifc](https://github.com/ThatOpen/engine_web-ifc). Check licenses for code, weights and dependencies separately, especially [InSpace](https://github.com/naver/inspace).
- **Paint and tile.** Prototype a user-correctable surface mask with [SAM 2](https://github.com/facebookresearch/sam2). Preserve shadows when recoloring. Use [OpenCV perspective transforms](https://docs.opencv.org/4.9.0/dd/d52/tutorial_js_geometric_transformations.html) to align tile to four corners, excluding furniture. Ask for a measured dimension before estimating quantities. These are building blocks for a preview.
- **Retail comparisons.** [Home Depot](https://www.homedepot.com/b/Flooring-Tile/Visualizer-Enabled/N-5yc1vZar0yZ1z1sewv) previews tile, [Sherwin-Williams](https://www.sherwin-williams.com/homeowners/colorsnap-mobile/color-selection-tools) recolors walls and [IKEA Kreativ](https://www.ikea.com/us/en/customer-service/knowledge/articles/6226432c-c257-4d49-bf04-cede16cae5c5.html) hides existing furniture. [Live Home 3D](https://www.livehome3d.com/) supports editable room designs.
- **Integration opportunity.** Compare [Roomvo](https://get.roomvo.com/solutions/visualizer-tile-retailers/), [Floorplanner](https://floorplanner.com/enterprise), [Planner 5D](https://support.planner5d.com/en/articles/15174556-business-integrations) and [magicplan’s API](https://apidocs.magicplan.app/). Let the owner share a selected room, preview a design and approve the installed product details coming back into that room.

## Business hypotheses

Test a paid ten-home builder pilot against a homeowner self-serve option. Track capture time, correction rate, support minutes avoided, speed to find equipment, repeat use and cost per home including storage and voice. One builder deployment validates a channel, not pricing or retention.

Earlier price ideas were experiments in USD. Try ten free items, $49 per home, $29 annually for ongoing services or $149 for professional setup. At $200 per property, 10,000 sales would gross $2 million before costs. This is arithmetic, not a forecast. Keep records exportable. Disclose affiliate commissions and rank replacements by verified fit. Explore property managers, insurance documentation, remote contractor preparation, accessible guidance and eventually robotics only after validating the core task.

## Visual evidence

Screenshots and photos below belong to their respective publishers. Links alongside each example identify the source. Store counts and pricing are snapshots. The Google Doc covers the illustrated comparison. The product and design ideas above extend it.

## Who maps how a house works?

**Omnee is the closest competitor. Crystal Creek Homes gives buyers a searchable map of their own home, with tappable equipment and a route to warranty support.**

![Crystal Creek Homes — image 1](images/market/crystal1.png)

*Crystal Creek Homes • From left, the assistant, the item directory with “Show Me” buttons, and a utility location marked inside a room. The screenshot shows a pin. It does not establish a verified pipe route.*

### What exists today

[Crystal Creek Homes](https://crystalcreekhomes.ca/omnee/) describes a buyer finding a shutoff or tapping a water heater. [Arkadia](https://arkadiaent.com/process/) captures the building before and after drywall. [Breaker Box](https://play.google.com/store/apps/details?id=net.bpi.breakerbox) records which fixtures a circuit serves. Each answers a different homeowner question.

### Where House Wayfinder could compete

Test whether a first-time visitor can go from a question to the correct physical component in under a minute, using a link on their own phone. Start with an existing house where nobody has a usable floor plan. Add construction records when available.

### How to read the evidence

December 28, 2026. Screenshots and photographs come from the linked builders and publishers. They illustrate published interfaces and procedures. No hands-on trials or independent accuracy tests were conducted. Store download counts are Android thresholds, not paid accounts or active homes.

## Omnee and Crystal Creek Homes

**The builder supplies the property information. The buyer receives the map through a phone app and can ask for help after moving in.**

![Omnee on Google Play — image 1](images/market/om1.png) ![Omnee on Google Play — image 2](images/market/om2.png) ![Omnee on Google Play — image 3](images/market/om3.png)

*Omnee on Google Play • Overhead house view, air conditioner maintenance guidance and a service request form with a photo field. These are publisher screenshots.*

### What happens at closing

[Crystal Creek’s August 14 launch](https://crystalcreekhomes.ca/news/crystal-creek-homes-launches-a-new-connected-homeowner-experience/) describes NoviHome during construction and Omnee after possession. Buyers get login instructions in their first week. [Omnee’s homeowner guide](https://www.omnee.ai/homeowners) says the private map draws on specifications, manuals and equipment information gathered with the builder.

### What the builder buys

[Omnee’s published pricing](https://www.omnee.ai/) lists one-time starting prices per home. Warranty Triage starts at $119. AI Customer Care starts at $299 and explicitly includes the digital twin, home data and assistant. Enterprise starts at $219 for high-volume builders. These are advertised entry prices. Crystal Creek’s contract terms are unknown.

### How strong is the evidence?

[Google Play](https://play.google.com/store/apps/details?id=com.omnee.OmneeApp) shows 1,000+ downloads. A named builder confirms distribution. Neither source establishes how many households use the map, how accurately it locates a hidden line, or whether a second owner inherits access. Omnee’s claim of six-plus support hours saved per home remains unverified.

## What builders record before drywall

**The construction window matters. A photo can preserve a visible pipe path that a finished-room scan will miss.**

![Arkadia — image 1](images/market/ark1.png)

*Arkadia • The builder illustrates its Matterport capture process. This is a construction image, not a screenshot of the buyer’s account.*

### Arkadia

[Arkadia’s process](https://arkadiaent.com/process/) includes Matterport scans at foundation, framing, pre-drywall and completion. Clients can revisit stages and compare them side by side. Buildertrend separately holds project updates, plans and warranties.

![Left and center, Wolfe Homes construction photos — image 1](images/market/wolf1.png) ![Left and center, Wolfe Homes construction photos — image 2](images/market/wolf2.png) ![Left and center, Wolfe Homes construction photos — image 3](images/market/jay1.jpg)

*Left and center, Wolfe Homes construction photos. Right, JayMarc Homes before drywall. Visible framing and utilities can be documented at this stage.*

### Three other ways builders preserve the record

[Wolfe Homes](https://wolfehomes.com/blog/why-we-use-3d-scanning-at-wolfe-homes) captures wiring, pipes, ducts and framing. [JayMarc Homes](https://www.jaymarchomes.com/resources/articles/the-hidden-details-that-make-a-custom-home-great/) says it scans every home before insulation. Neither page establishes whether owners can independently log in and trace a system.

[ZM Construction](https://zmconstruction.com/virtual-tours/) records a room-by-room video in every home. This is a lower-cost format to test. A user would still need a way to jump directly to the right wall.

### Implication for Wayfinder

Attach the original image, date and room to each recorded route. Distinguish a photographed path from a proposed plan or an owner’s recollection.

## Existing homes without a full scan

**MyHome360 is the closest visual comparison for a homeowner who can supply a sketch and equipment photos.**

![MyHome360 — image 1](images/market/my1.png)

*MyHome360 • Publisher sample showing a room layout with equipment locations. It illustrates the editor and sample data, not a customer installation.*

### MyHome360

[The floor-plan editor](https://myhomeservice360.com/homeowners/features/) starts with a drawing or photo of a sketch. Owners add room dimensions, doors and windows, then attach equipment, shutoffs and photos. [Google Play](https://play.google.com/store/apps/details?id=com.thecompendiumco.mhshome) showed 1+ downloads. The small Android footprint offers little evidence about usability.

### ShutOff Walk and Shutoff Map

[ShutOff Walk](https://apps.apple.com/ca/app/shutoff-walk/id6842057987) lets owners mark a handle on a photo, write its location and edit instructions. Three shutoffs are free. The paid tier can export a sitter’s PDF. The Canadian listing lacked enough reviews for a summary.

[Shutoff Map](https://apps.apple.com/us/app/shutoff-map/id6846213544) attaches numbered labels to switches and valves and records what each controls. It offers a sample home and keeps data on the owner’s devices and iCloud.

### Home Anatomy

[Home Anatomy](https://homeanatomy.co/) advertises QR access to approved emergency information, photos and steps. Independent evidence of adoption and successful visitor navigation was unavailable.

## Finding an item and tracing a circuit

### HouseBook • Search by location

![HouseBook on Google Play — image 1](images/market/book1.png) ![HouseBook on Google Play — image 2](images/market/book2.png) ![HouseBook on Google Play — image 3](images/market/book3.png)

*HouseBook on Google Play • Inventory list, photo collections and item entry.*

[HouseBook](https://play.google.com/store/apps/details?id=chenige.chkchk.wairz) pairs photos with location tags. Owners can search belongings and share inventories with tenants. Google Play showed 100,000+ downloads and roughly 1,230 reviews at 4.5 stars. One reviewer liked adding multiple photos. A paid user reported missing records. These are individual experiences, not estimates of failure rates.

### Breaker Box • Identify what a breaker controls

![Breaker Box on Google Play — image 1](images/market/box1.png) ![Breaker Box on Google Play — image 2](images/market/box2.png) ![Breaker Box on Google Play — image 3](images/market/box3.png)

*Breaker Box on Google Play • Panel labeling, circuit assignments and a choice of panels.*

[Breaker Box](https://play.google.com/store/apps/details?hl=en-US&id=net.bpi.breakerbox) lets owners assign rooms, fixtures and notes to breakers and print a circuit directory. Google Play showed 10,000+ downloads. A directory can tell you which breaker serves an outlet even when nobody knows the wire’s route.

### Design decision

Store “where it is” and “what it controls” as separate facts. A verified connection should remain useful even if the exact cable path is unknown.

## What a phone scan can deliver

### ItemMap • Searchable visible objects

![ItemMap on Google Play — image 1](images/market/item2.png) ![ItemMap on Google Play — image 2](images/market/item3.png) ![ItemMap on Google Play — image 3](images/market/item4.png)

*ItemMap on Google Play • Shelf capture, a room scan and the spatial inventory alongside item photos.*

[ItemMap](https://play.google.com/store/apps/details?id=app.itemmap.mobile) processes video on its servers and recommends several slow sweeps of a room. The Android listing showed 100+ downloads. Its [pricing page](https://itemmap.app/pricing) offers a free first room and $149.99 annually thereafter. The screenshots show object placement. They do not demonstrate continuous navigation through an entire property.

### magicplan • Floor plans and field documentation

![magicplan on Google Play — image 1](images/market/magic3.png) ![magicplan on Google Play — image 2](images/market/plan1.png) ![magicplan on Google Play — image 3](images/market/plan2.png)

*magicplan on Google Play • Room capture and field notes with photos and media.*

[magicplan](https://play.google.com/store/apps/details?id=com.sensopia.magicplan) showed 10 million+ Android downloads and about 129,000 reviews. It supports room drawings and shareable reports. A reviewer reported capture crashes. The scale of this professional market does not establish demand for homeowner navigation.

### Other capture options

[CubiCasa](https://www.clearcapital.com/clear-capital-acquires-floor-plan-app-cubicasa-clear-capital-in-the-news/) offered sub-five-minute capture by 2021. [Polycam](https://poly.cam/floor-plan-creator) provides editable plans. [Matterport](https://matterport.com/digital-twin-features) supports walkthroughs with point-of-interest tags. Capture time and time until a usable map is available are different measures.

## From an appliance to a service record

### HomeZada • A buyer can explore a sample house

![HomeZada Mobile on Google Play — image 1](images/market/zada1.png) ![HomeZada Mobile on Google Play — image 2](images/market/zada2.png) ![HomeZada Mobile on Google Play — image 3](images/market/zada3.png)

*HomeZada Mobile on Google Play • Inventory dashboard, rooms and items within a room.*

[Browse the public sample listings](https://www.homezada.com/listings). Buyers can browse rooms, projects and warranty files. [HomeZada’s October 2024 release](https://zen.homezada.com/2024/10/18/homezada-extends-home-inventory-ai-with-bar-codes-receipts-and-owner-manuals/) describes extracting model and serial numbers from data plates and purchase dates from receipts.

[Google Play](https://play.google.com/store/apps/details?id=com.homezada.mobile) showed 10,000+ downloads and 56 reviews at 2.3 stars. In [US iOS reviews](https://apps.apple.com/us/app/homezada-home-management/id473722482?see-all=reviews), one user praised room photo recognition while another reported refund friction. Neither review validates the sale handoff.

### Homer and Warranty Keeper

![Left pair, Homer’s home dashboard and assistant — image 1](images/market/homer1.png) ![Left pair, Homer’s home dashboard and assistant — image 2](images/market/homer3.png) ![Left pair, Homer’s home dashboard and assistant — image 3](images/market/war1.png) ![Left pair, Homer’s home dashboard and assistant — image 4](images/market/war3.png)

*Left pair, Homer’s home dashboard and assistant. Right pair, Warranty Keeper’s warranty list and receipt entry. Both sets come from Google Play.*

[Homer](https://play.google.com/store/apps/details?id=se.homeowner) organizes property documents and appliance information. Google Play showed 50,000+ downloads and 250 reviews. [Warranty Keeper](https://play.google.com/store/apps/details?id=com.warranty_keeper) alerts owners before expiry and showed 10,000+ downloads and 340 reviews.

**For a microwave, save the label, receipt and warranty terms together. Show the expiry as unknown until the evidence supports a date.**

## Homeowner handoff and ongoing care

![Casa — image 1](images/market/casa2.png)

*Casa • Published illustration of a cutaway home and a component record. This marketing image does not demonstrate a live scan or measured accuracy.*

### Casa and HomeSpark

[Casa](https://getcasa.com/benefits/inventory) uses a home model and equipment details to brief its concierge and maintenance teams. [HomeSpark](https://apps.apple.com/us/app/id6754047505) advertises an iPhone walkthrough taking five to seven minutes per 1,000 square feet, appliance pins and close-up images. Its US listing showed four ratings. A reviewer described dishwasher troubleshooting, not map accuracy.

### Seekr

[Seekr’s July 2026 release notes](https://apps.apple.com/us/app/seekr-home-inventory/id6755636566) describe combining LiDAR room scans and guiding owners to tagged objects in augmented reality. The US listing offered $9.99 annually or $19.99 lifetime and lacked enough ratings for a review summary.

### Three ways to transfer knowledge at closing

[HomeHelp.ai](https://homehelp.ai/home-handoff) collects seller-approved records, shutoff details, videos and buyer questions. Independent buyer outcomes remain unverified.

[Homvio’s example](https://www.homv.io/) includes a furnace’s filter size, service date and spare-filter location. Its [transfer process](https://www.homv.io/help/handoff-when-selling) moves the home record into the buyer’s account.

[HomeBinder](https://pages.homebinder.com/homeowner-help-center-0) supports selective seller reports or complete transfers. In a [homeowner discussion](https://www.reddit.com/r/homeowners/comments/mu5u2z), a recipient through an inspector reported little ongoing use. Distribution alone does not prove repeat use.

## What to test before investing in 3D

**The strongest competitor already sells a builder-funded home map. The unanswered question is how quickly an unfamiliar person can find the right equipment with little setup by the owner.**

### 1   Test a real house without a floor plan

Use the [House Wayfinder prototype](https://github.com/n8watkins/house-wayfinder) to record the water shutoff, water heater and electrical panel. Keep the current link, marked photos and offline access. Time the owner from the first photo to a shareable guide. Record which steps require help.

### 2   Compare two ways to find the same equipment

Give one group a labeled equipment photo and a written location. Give another group the same information plus photos of each turn. Start at the entrance. Ask visitors to point out the target without operating anything. Track time, wrong turns, wrong components and calls for assistance.

Use 60 seconds as an initial test target. This is a proposed benchmark, not an observed competitor result. If most visitors succeed with a single photo, reserve the route feature for difficult locations.

### 3   Ask a builder for one pre-drywall record

Compare a recorded walkthrough with a room-indexed guide. Ask the builder to verify which runs are visible, which devices they serve, and where coverage ends. Label each fact as documented, owner-reported or unknown. Avoid inferring concealed routes from a finished-room image.

### 4   Test the business case

Ask builders for actual setup time, repeated questions after closing and support minutes per home. Compare those costs with a paid pilot. Omnee’s $299 entry price bundles warranty support and a digital twin, so it cannot establish the price of a map alone.

### Technical projects to watch

[Levanta](https://github.com/EazyHood/levanta) converts phone video into plans and 3D geometry. Its [September 2026 benchmarks](https://github.com/EazyHood/levanta/blob/main/CHANGELOG.md) reported camera drift of 0.5–0.8 m. [AHA-3D](https://github.com/KevinXu02/aha-3d) released editable room reconstruction in December 2026 and requires CUDA. Both warrant testing against measured rooms before use for infrastructure locations.

