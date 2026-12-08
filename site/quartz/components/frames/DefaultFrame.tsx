import { PageFrame, PageFrameProps } from "./types"
import HeaderConstructor from "../Header"
import { Home, TopicHead, TopicNav, TopNav, isHome } from "../roadmap"

const Header = HeaderConstructor()

/**
 * The default page frame, in the path-first design (#20). The "left sidebar" is the top bar: it keeps
 * its class names because the language switch, search and dark mode scripts look for them.
 */
export const DefaultFrame: PageFrame = {
  name: "default",
  render({
    componentData,
    header,
    beforeBody,
    pageBody: Content,
    afterBody,
    left,
    right,
    footer,
    sidebars,
  }: PageFrameProps) {
    const home = isHome(componentData.fileData.slug as string)
    return (
      <>
        <div class="left sidebar" data-sidebar-mode={sidebars?.left ?? "fit"}>
          {left.map((BodyComponent) => (
            <BodyComponent {...componentData} />
          ))}
          <TopNav {...componentData} />
        </div>
        <div class={home ? "center rm-is-home" : "center"}>
          {home ? (
            <Home {...componentData} />
          ) : (
            <>
              <div class="page-header">
                <Header {...componentData}>
                  {header.map((HeaderComponent) => (
                    <HeaderComponent {...componentData} />
                  ))}
                </Header>
                <div class="popover-hint">
                  {beforeBody.map((BodyComponent) => (
                    <BodyComponent {...componentData} />
                  ))}
                </div>
              </div>
              <TopicHead {...componentData} />
              <Content {...componentData} />
              <TopicNav {...componentData} />
              <div class="page-footer">
                {afterBody.map((BodyComponent) => (
                  <BodyComponent {...componentData} />
                ))}
              </div>
            </>
          )}
        </div>
        <div class="right sidebar" data-sidebar-mode={sidebars?.right ?? "fit"}>
          {!home && right.map((BodyComponent) => <BodyComponent {...componentData} />)}
        </div>
        {footer.map((FooterComponent) => (
          <FooterComponent {...componentData} />
        ))}
      </>
    )
  },
}
