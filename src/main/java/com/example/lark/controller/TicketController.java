package com.example.lark.controller;

import com.baomidou.mybatisplus.core.conditions.query.LambdaQueryWrapper;
import com.baomidou.mybatisplus.core.metadata.IPage;
import com.example.lark.dto.TicketCloseDTO;
import com.example.lark.dto.TicketTransferDTO;
import com.example.lark.entity.Result;
import com.example.lark.entity.Ticket;
import com.example.lark.entity.User;
import com.example.lark.service.TicketService;
import com.example.lark.service.UserService;
import com.example.lark.vo.HandlerVO;
import com.example.lark.vo.TicketDetailVO;
import jakarta.annotation.Resource;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * 工单处理接口。
 *
 * 当前登录用户 id 由 AuthInterceptor 校验 token 后放进 request 的 loginUserId 属性，
 * 这里统一用 currentUserId(request) 取，不用前端传 userId（防止越权）。
 */
@CrossOrigin(origins = "*")
@RestController
@RequestMapping("/ticket")
public class TicketController {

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
        return Result.success(ticketService.poolPage(pageNum, pageSize, keyword, type));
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
        return Result.success(
                ticketService.myPage(userId, group, pageNum, pageSize, keyword, type));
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

    /** 详情 + 流转记录 */
    @GetMapping("/{id}")
    public Result<TicketDetailVO> detail(@PathVariable Long id) {
        return Result.success(ticketService.detail(id));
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

    // ==================== 小工具 ====================

    private Long currentUserId(HttpServletRequest request) {
        return (Long) request.getAttribute("loginUserId");
    }

    /** JWT 里只有 userId，姓名查库；查不到就用 id 兜底 */
    private String currentUsername(Long userId) {
        User user = userService.getById(userId);
        return user == null ? String.valueOf(userId) : user.getUsername();
    }
}
