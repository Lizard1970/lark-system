package com.example.lark.controller;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.example.lark.common.TicketDict;
import com.example.lark.dto.TicketCloseDTO;
import com.example.lark.dto.TicketCommentDTO;
import com.example.lark.dto.TicketCreateDTO;
import com.example.lark.dto.TicketTransferDTO;
import com.example.lark.entity.Result;
import com.example.lark.entity.Ticket;
import com.example.lark.entity.TicketComment;
import com.example.lark.entity.User;
import com.example.lark.service.TicketService;
import com.example.lark.service.UserService;
import com.example.lark.vo.DictItemVO;
import com.example.lark.vo.HandlerVO;
import com.example.lark.vo.TicketDetailVO;
import com.example.lark.vo.TicketStatsVO;
import jakarta.annotation.Resource;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 工单接口。
 *
 * 当前登录用户 id 由 AuthInterceptor 校验 token 后放进 request 的 loginUserId 属性，
 * 这里统一用 currentUserId(request) 取，不用前端传 userId（防止越权）。
 */
@CrossOrigin(origins = "*")
@RestController
@RequestMapping("/ticket")
public class TicketController {

    /** 单页最大条数：防止前端传 pageSize=100000 把库拖死 */
    private static final int MAX_PAGE_SIZE = 100;

    @Resource
    private TicketService ticketService;

    @Resource
    private UserService userService;

    /** 工单池分页 */
    @GetMapping("/pool/page")
    public Result<IPage<Ticket>> pool(
            @RequestParam(defaultValue = "1") Integer pageNum,
            @RequestParam(defaultValue = "10") Integer pageSize,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) String type) {
        return Result.success(ticketService.poolPage(
                safePageNum(pageNum), safePageSize(pageSize), keyword, type));
    }

    /** 我处理的分页：group=active 处理中 / done 已关闭 */
    @GetMapping("/mine/page")
    public Result<IPage<Ticket>> mine(
            @RequestParam(defaultValue = "active") String group,
            @RequestParam(defaultValue = "1") Integer pageNum,
            @RequestParam(defaultValue = "10") Integer pageSize,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) String type,
            HttpServletRequest request) {

        Long userId = currentUserId(request);
        return Result.success(ticketService.myPage(userId, group,
                safePageNum(pageNum), safePageSize(pageSize), keyword, type));
    }

    /** 我提交的分页：group=all/pending/processing/closed/canceled */
    @GetMapping("/created/page")
    public Result<IPage<Ticket>> created(
            @RequestParam(defaultValue = "all") String group,
            @RequestParam(defaultValue = "1") Integer pageNum,
            @RequestParam(defaultValue = "10") Integer pageSize,
            @RequestParam(required = false) String keyword,
            @RequestParam(required = false) String type,
            HttpServletRequest request) {

        Long userId = currentUserId(request);
        return Result.success(ticketService.createdPage(userId, group,
                safePageNum(pageNum), safePageSize(pageSize), keyword, type));
    }

    /** 转派下拉：所有用户，只查 id 和 username 两列 */
    @GetMapping("/handlers")
    public Result<List<HandlerVO>> handlers() {
        List<User> users = userService.list(
                new LambdaQueryWrapper<User>()
                        .select(User::getId, User::getUsername)
                        .orderByAsc(User::getId)
        );

        List<HandlerVO> list = users.stream().map(u -> {
            HandlerVO vo = new HandlerVO();
            vo.setId(u.getId());
            vo.setUsername(u.getUsername());
            return vo;
        }).toList();

        return Result.success(list);
    }

    /**
     * 字典：类型 / 优先级 / 状态。
     * 前端下拉框和徽标文案都从这里取，改文案只改 TicketDict 一处。
     */
    @GetMapping("/dict")
    public Result<Map<String, List<DictItemVO>>> dict() {
        Map<String, List<DictItemVO>> dict = new LinkedHashMap<>();
        dict.put("type", TicketDict.typeItems());
        dict.put("priority", TicketDict.priorityItems());
        dict.put("status", TicketDict.statusItems());
        return Result.success(dict);
    }

    /** 概览数字：进页面第一屏用 */
    @GetMapping("/stats/summary")
    public Result<TicketStatsVO> stats(HttpServletRequest request) {
        return Result.success(ticketService.stats(currentUserId(request)));
    }

    /** 详情 + 流转记录 + 评论 + 权限位 */
    @GetMapping("/{id}")
    public Result<TicketDetailVO> detail(@PathVariable Long id, HttpServletRequest request) {
        return Result.success(ticketService.detail(id, currentUserId(request)));
    }

    /** 提交工单 */
    @PostMapping("/add")
    public Result<Ticket> add(@Valid @RequestBody TicketCreateDTO dto,
                              HttpServletRequest request) {
        Long userId = currentUserId(request);
        return Result.success(ticketService.create(dto, userId, currentUsername(userId)));
    }

    /** 接单 */
    @PostMapping("/{id}/claim")
    public Result<Object> claim(@PathVariable Long id, HttpServletRequest request) {
        Long userId = currentUserId(request);
        ticketService.claim(id, userId, currentUsername(userId));
        return Result.success(null);
    }

    /** 转派 */
    @PostMapping("/{id}/transfer")
    public Result<Object> transfer(@PathVariable Long id,
                                   @Valid @RequestBody TicketTransferDTO dto,
                                   HttpServletRequest request) {
        Long userId = currentUserId(request);
        ticketService.transfer(id, userId, currentUsername(userId),
                dto.getHandlerId(), dto.getRemark());
        return Result.success(null);
    }

    /** 关闭 */
    @PostMapping("/{id}/close")
    public Result<Object> close(@PathVariable Long id,
                                @Valid @RequestBody TicketCloseDTO dto,
                                HttpServletRequest request) {
        Long userId = currentUserId(request);
        ticketService.close(id, userId, currentUsername(userId), dto.getRemark());
        return Result.success(null);
    }

    /** 撤回 */
    @PostMapping("/{id}/cancel")
    public Result<Object> cancel(@PathVariable Long id, HttpServletRequest request) {
        Long userId = currentUserId(request);
        ticketService.cancel(id, userId, currentUsername(userId));
        return Result.success(null);
    }

    /** 评论 */
    @PostMapping("/{id}/comment")
    public Result<TicketComment> comment(@PathVariable Long id,
                                         @Valid @RequestBody TicketCommentDTO dto,
                                         HttpServletRequest request) {
        Long userId = currentUserId(request);
        return Result.success(
                ticketService.comment(id, userId, currentUsername(userId), dto.getContent()));
    }

    // ==================== 小工具 ====================

    private Long currentUserId(HttpServletRequest request) {
        return (Long) request.getAttribute("loginUserId");
    }

    /** JWT 里只有 userId，姓名查库；查不到就用 id 兜底 */
    private String currentUsername(Long userId) {
        User user = userService.getById(userId);
        return user == null ? String.valueOf(userId) : user.getUsername();
    }

    /** 页码兜底：负数、超大值都会被拉回合理区间，避免 SQL offset 异常 */
    private int safePageNum(Integer pageNum) {
        return pageNum == null || pageNum < 1 ? 1 : pageNum;
    }

    private int safePageSize(Integer pageSize) {
        if (pageSize == null || pageSize < 1) {
            return 10;
        }
        return Math.min(pageSize, MAX_PAGE_SIZE);
    }
}
